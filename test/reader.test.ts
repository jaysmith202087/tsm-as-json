import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  TSMReader,
  TSMFormatError,
  formatISO,
  parseKey,
  snappyDecode,
  tsmToJSON,
  toNanos,
} from '../src/index.js';
import { openTSMFile, readTSMFile } from '../src/node.js';

const fixture = (name: string) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));
const sampleBytes = new Uint8Array(readFileSync(fixture('sample.tsm')));

// Written by InfluxDB's own tsm1 writer (see scripts/fixturegen).
interface Expected {
  series: Array<{ key: string; type: string; points: Array<{ time: string; value: unknown }> }>;
}
const expected: Expected = JSON.parse(readFileSync(fixture('sample.expected.json'), 'utf8'));

function expectedValue(type: string, v: unknown): unknown {
  if (type === 'integer' || type === 'unsigned') return BigInt(v as string);
  if (type === 'float' && typeof v === 'string') {
    return v === 'Infinity' ? Infinity : v === '-Infinity' ? -Infinity : v === '-0' ? -0 : NaN;
  }
  return v;
}

describe('TSMReader against InfluxDB-written fixtures', () => {
  it('reads the index', async () => {
    const r = await TSMReader.open(sampleBytes);
    expect(r.version).toBe(1);
    expect(r.keys()).toEqual(expected.series.map((s) => s.key));
    for (const s of expected.series) expect(r.info(s.key)?.type).toBe(s.type);
    expect(r.info('disk,device=sda1,path=/#!~#used_percent')?.entries).toHaveLength(3);
  });

  for (const s of expected.series) {
    it(`decodes ${s.type} series ${s.key} exactly`, async () => {
      const r = await TSMReader.open(sampleBytes);
      const got = await r.readSeries(s.key);
      expect(got.times.map(String)).toEqual(s.points.map((p) => p.time));
      expect(got.values.length).toBe(s.points.length);
      got.values.forEach((v, i) => {
        const want = expectedValue(s.type, s.points[i].value);
        if (typeof want === 'number') expect(Object.is(v, want)).toBe(true);
        else expect(v).toEqual(want);
      });
    });
  }

  it('reads a tiny file from disk', async () => {
    const doc = await readTSMFile(fixture('tiny.tsm'), { time: 'ns' });
    expect(doc.series).toEqual([
      { key: 'tiny#!~#v', measurement: 'tiny', tags: {}, field: 'v', type: 'boolean', count: 1, points: [{ time: '1', value: true }] },
    ]);
  });

  it('filters by measurement, field and time range', async () => {
    const r = await openTSMFile(fixture('sample.tsm'));
    try {
      const doc = await tsmToJSON(r, {
        measurements: ['cpu'],
        fields: ['usage_user'],
        start: '2025-12-11T00:00:10Z',
        end: 1765411200000000000n + 30_000_000_000n,
        time: 'ns',
      });
      expect(doc.seriesCount).toBe(1);
      expect(doc.series[0].points!.map((p) => p.time)).toEqual([
        '1765411210000000000',
        '1765411220000000000',
        '1765411230000000000',
      ]);
    } finally {
      await r.close();
    }
  });

  it('formats JSON values safely', async () => {
    const doc = await tsmToJSON(sampleBytes, { keyPrefix: 'mem,host=server01#!~#huge' });
    const values = doc.series[0].points!.map((p) => p.value);
    expect(values).toEqual(['9223372036854775807', '-9223372036854775808', 0, '-9007199254740993', '9007199254740993']);
    const special = await tsmToJSON(sampleBytes, { keyPrefix: 'cpu,host=server02', layout: 'columns' });
    expect(special.series[0].values!.slice(9, 11)).toEqual(['Infinity', '-Infinity']);
    expect(JSON.parse(JSON.stringify(special)).series[0].values[0]).toBe(0);
  });

  it('parses escaped keys', async () => {
    const r = await TSMReader.open(sampleBytes);
    const info = r.keyInfos().find((k) => k.measurement === 'weather station')!;
    expect(info.tags).toEqual({ city: 'New York', note: 'a,b=c' });
    expect(info.field).toBe('temp\\ f');
  });

  it('detects corruption', async () => {
    const r = await TSMReader.open(sampleBytes);
    const entry = r.info('single#!~#value')!.entries[0];
    const bad = sampleBytes.slice();
    bad[entry.offset + 6] ^= 0xff;
    const br = await TSMReader.open(bad);
    await expect(br.readSeries('single#!~#value')).rejects.toThrow(/checksum/);
    await expect(TSMReader.open(new Uint8Array(20))).rejects.toThrow(TSMFormatError);
  });
});

describe('helpers', () => {
  it('formats ISO times with nanoseconds, including before 1970', () => {
    expect(formatISO(0n)).toBe('1970-01-01T00:00:00Z');
    expect(formatISO(1n)).toBe('1970-01-01T00:00:00.000000001Z');
    expect(formatISO(-1n)).toBe('1969-12-31T23:59:59.999999999Z');
    expect(formatISO(1765411200123456789n)).toBe('2025-12-11T00:00:00.123456789Z');
    expect(formatISO(1765411200120000000n)).toBe('2025-12-11T00:00:00.12Z');
  });

  it('parses time inputs', () => {
    expect(toNanos('2025-12-11T00:00:00.123456789Z')).toBe(1765411200123456789n);
    expect(toNanos('1765411200000000000')).toBe(1765411200000000000n);
    expect(toNanos(new Date(0))).toBe(0n);
    expect(toNanos('1970-01-01T01:00:00+01:00')).toBe(0n);
  });

  it('parses keys', () => {
    expect(parseKey('cpu,host=a,region=us\\ west#!~#usage')).toEqual({
      seriesKey: 'cpu,host=a,region=us\\ west',
      measurement: 'cpu',
      tags: { host: 'a', region: 'us west' },
      field: 'usage',
    });
  });

  it('decodes snappy copies', () => {
    // "abcabcabcabc": literal "abc" then a 9-byte copy at offset 3
    const enc = new Uint8Array([12, 0x08, 0x61, 0x62, 0x63, 0x15, 0x03]);
    expect(new TextDecoder().decode(snappyDecode(enc))).toBe('abcabcabcabc');
  });
});

describe('CLI', () => {
  const run = (...args: string[]) =>
    execFileSync(process.execPath, ['--import', 'tsx', fileURLToPath(new URL('../src/cli.ts', import.meta.url)), ...args], {
      encoding: 'utf8',
    });

  it('prints a valid JSON document', () => {
    const doc = JSON.parse(run(fixture('sample.tsm'), '--pretty', '-m', 'net'));
    expect(doc.seriesCount).toBe(1);
    expect(doc.series[0].points.at(-1).value).toBe('18446744073709551615');
  });

  it('prints NDJSON and key listings', () => {
    const lines = run(fixture('sample.tsm'), '--ndjson').trim().split('\n');
    expect(lines).toHaveLength(expected.series.length);
    const keys = JSON.parse(run(fixture('sample.tsm'), '--keys'));
    expect(keys.keyCount).toBe(expected.series.length);
  });

  it('handles multiple files', () => {
    const doc = JSON.parse(run(fixture('tiny.tsm'), fixture('tiny.tsm')));
    expect(doc.files).toHaveLength(2);
  });
});
