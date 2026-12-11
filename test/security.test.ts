import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  TSMFormatError,
  TSMReader,
  decodeBlock,
  decodeBooleans,
  decodeFloats,
  decodeIntegers,
  decodeSimple8b,
  decodeStrings,
  decodeTimestamps,
  parseKey,
  snappyDecode,
  toNanos,
  tsmToJSON,
} from '../src/index.js';

const fixture = (name: string) => new Uint8Array(readFileSync(fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url))));
const sample = fixture('sample.tsm');

// Deterministic PRNG so failures reproduce.
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Anything thrown must be a TSMFormatError: no RangeError/TypeError crashes, no hangs. */
async function mustFailCleanly(fn: () => unknown | Promise<unknown>): Promise<void> {
  try {
    await fn();
  } catch (err) {
    if (!(err instanceof TSMFormatError)) throw err;
  }
}

describe('hostile input', () => {
  it('survives thousands of mutated files', async () => {
    const rand = rng(1234);
    const started = Date.now();
    for (let iter = 0; iter < 3000; iter++) {
      const b = sample.slice();
      const kind = iter % 4;
      if (kind === 0) {
        for (let k = 0; k < 1 + Math.floor(rand() * 8); k++) b[Math.floor(rand() * b.length)] = Math.floor(rand() * 256);
      } else if (kind === 1) {
        // Corrupt the index region, where offsets and sizes live.
        const idx = Number(new DataView(b.buffer).getBigUint64(b.length - 8));
        for (let k = 0; k < 4; k++) b[idx + Math.floor(rand() * (b.length - idx))] = Math.floor(rand() * 256);
      } else if (kind === 2) {
        b[b.length - 1 - Math.floor(rand() * 8)] = Math.floor(rand() * 256); // footer offset
      }
      const input = kind === 3 ? b.subarray(0, Math.floor(rand() * b.length)) : b;
      await mustFailCleanly(async () => {
        const r = await TSMReader.open(input);
        for (const key of r.keys()) await r.readSeries(key, { verifyChecksums: false });
      });
    }
    expect(Date.now() - started).toBeLessThan(60_000);
  }, 90_000);

  it('survives random bytes in every decoder', async () => {
    const rand = rng(99);
    const decoders = [decodeTimestamps, decodeFloats, decodeIntegers, decodeBooleans, decodeStrings, decodeBlock, snappyDecode];
    for (let iter = 0; iter < 20_000; iter++) {
      const len = Math.floor(rand() * 64);
      const b = new Uint8Array(len);
      for (let i = 0; i < len; i++) b[i] = Math.floor(rand() * 256);
      // Bias the header byte toward valid encodings so the decoders get past the first check.
      if (len > 0 && rand() < 0.7) b[0] = (Math.floor(rand() * 3) << 4) | (b[0] & 0x0f);
      for (const d of decoders) await mustFailCleanly(() => (d as (x: Uint8Array) => unknown)(b));
    }
    await mustFailCleanly(() => decodeSimple8b(new Uint8Array(7)));
  }, 60_000);

  it('refuses decompression bombs and huge RLE counts without allocating', () => {
    // Snappy header claiming 2 GB of output from 6 bytes.
    expect(() => snappyDecode(new Uint8Array([0x80, 0x80, 0x80, 0x80, 0x08, 0x00]))).toThrow(TSMFormatError);

    // RLE timestamps claiming 2^50 points.
    const rle = new Uint8Array([0x20, 0, 0, 0, 0, 0, 0, 0, 1, 1, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x01]);
    expect(() => decodeTimestamps(rle)).toThrow(/exceeds the limit/);

    // RLE integers claiming 2^40 repeats.
    const rleInt = new Uint8Array([0x20, 0, 0, 0, 0, 0, 0, 0, 2, 2, 0x80, 0x80, 0x80, 0x80, 0x80, 0x20]);
    expect(() => decodeIntegers(rleInt)).toThrow(/exceeds the limit/);

    // Simple8b selector-0 words expand 8 bytes into 240 values; the cap still applies.
    expect(() => decodeSimple8b(new Uint8Array(8 * 10), 1000)).toThrow(/exceeds the limit/);
  });

  it('honours a custom maxPointsPerBlock', async () => {
    const r = await TSMReader.open(sample);
    await expect(r.readSeries('cpu,host=server01,region=us-east#!~#usage_user', { maxPointsPerBlock: 100 })).rejects.toThrow(
      /exceeds the limit of 100/,
    );
  });

  it('rejects index entries pointing outside the data section', async () => {
    const b = sample.slice();
    const r = await TSMReader.open(b);
    const idx = r.indexOffset;
    // First index entry: keyLen(2) key type(1) count(2) then minTime(8) maxTime(8) offset(8) size(4)
    const keyLen = new DataView(b.buffer).getUint16(idx);
    const sizePos = idx + 2 + keyLen + 3 + 24;
    new DataView(b.buffer).setUint32(sizePos, 0xffffffff);
    await expect(TSMReader.open(b)).rejects.toThrow(/outside the data section/);
  });

  it('cannot be used for prototype pollution through tag names', async () => {
    const doc = await tsmToJSON(fixture('hostile.tsm'), { time: 'ns' });
    const tags = doc.series[0].tags;
    expect(Object.keys(tags)).toEqual(['__proto__', 'constructor']);
    expect(Object.getPrototypeOf(tags)).toBe(Object.prototype);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(JSON.parse(JSON.stringify(doc)).series[0].tags.__proto__).toBe('polluted');
    expect(doc.series[0].points!.map((p) => p.value)).toEqual(['nul\u0000inside', '\u0000']);
    expect(parseKey('m,__proto__=a#!~#f').tags.__proto__).toBe('a');
  });

  it('limits time-string length (no regex backtracking on huge input)', () => {
    expect(() => toNanos('1'.repeat(10_000) + 'x')).toThrow(RangeError);
  });
});
