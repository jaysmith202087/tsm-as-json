#!/usr/bin/env node
import { createWriteStream, readFileSync, statSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { once } from 'node:events';
import { parseArgs } from 'node:util';
import type { Writable } from 'node:stream';
import { formatTime, seriesToJSON, type IntegerFormat, type Layout, type TimeFormat } from './json.js';
import { openTSMFile } from './node.js';
import type { FilterOptions } from './reader.js';
import { loadTSMIntoPostgres, type LoadOptions } from './postgres.js';

const HELP = `Usage: tsm-as-json <file.tsm | shard-dir>... [options]

Read InfluxDB TSM files and print their contents as JSON.

Output:
  -o, --output <file>       Write to a file instead of stdout
  -p, --pretty              Pretty-print (ignored with --ndjson)
      --ndjson              One JSON object per series per line (streams; best for big files)
      --keys                Only list keys with type, point count and time range
      --time <fmt>          iso (default) | ns | us | ms | s
      --integers <fmt>      auto (default) | string | number
      --layout <layout>     points (default) | columns

Filters:
  -m, --measurement <name>  Only this measurement (repeatable)
  -f, --field <name>        Only this field (repeatable)
  -k, --key <prefix>        Only keys starting with this prefix
      --start <time>        Inclusive start (RFC 3339 or integer nanoseconds)
      --end <time>          Inclusive end   (RFC 3339 or integer nanoseconds)

Load into PostgreSQL (needs the "pg" package installed):
      --postgres <url>      Connection string, e.g. postgres://user:pass@host:5432/db
                            (or set DATABASE_URL and pass --postgres env)
      --table <name>        Target table (default tsm_series / tsm_points)
      --mode <mode>         series (default: JSONB array per series) | points (row per point)
      --replace             Delete rows previously loaded from the same file first
      --chunk-size <n>      Series mode: max points per row (default 10000)

Other:
      --no-verify           Skip CRC32 checks on blocks
  -h, --help                Show this help
  -v, --version             Show the version

Examples:
  tsm-as-json 000000001-000000001.tsm --pretty
  tsm-as-json /var/lib/influxdb/data/telegraf/autogen/1 --ndjson -m cpu > cpu.ndjson
  tsm-as-json data.tsm --keys
  tsm-as-json data.tsm --postgres postgres://localhost/metrics --mode points
`;

function version(): string {
  try {
    const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));
    return String(pkg.version);
  } catch {
    return 'unknown';
  }
}

function expandInputs(inputs: string[]): string[] {
  const files: string[] = [];
  for (const input of inputs) {
    if (statSync(input).isDirectory()) {
      const tsm = readdirSync(input).filter((n) => n.endsWith('.tsm')).sort().map((n) => join(input, n));
      if (tsm.length === 0) throw new Error(`no .tsm files in directory ${input}`);
      files.push(...tsm);
    } else {
      files.push(input);
    }
  }
  return files;
}

async function write(out: Writable, chunk: string): Promise<void> {
  if (!out.write(chunk)) await once(out, 'drain');
}

function oneOf<T extends string>(name: string, value: string | undefined, allowed: readonly T[], fallback: T): T {
  if (value === undefined) return fallback;
  if (!(allowed as readonly string[]).includes(value)) {
    throw new Error(`--${name} must be one of: ${allowed.join(', ')}`);
  }
  return value as T;
}

async function main(argv: string[]): Promise<number> {
  const { values: opts, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      output: { type: 'string', short: 'o' },
      pretty: { type: 'boolean', short: 'p' },
      ndjson: { type: 'boolean' },
      keys: { type: 'boolean' },
      time: { type: 'string' },
      integers: { type: 'string' },
      layout: { type: 'string' },
      measurement: { type: 'string', short: 'm', multiple: true },
      field: { type: 'string', short: 'f', multiple: true },
      key: { type: 'string', short: 'k' },
      start: { type: 'string' },
      end: { type: 'string' },
      'no-verify': { type: 'boolean' },
      postgres: { type: 'string' },
      table: { type: 'string' },
      mode: { type: 'string' },
      replace: { type: 'boolean' },
      'chunk-size': { type: 'string' },
      help: { type: 'boolean', short: 'h' },
      version: { type: 'boolean', short: 'v' },
    },
  });

  if (opts.help) {
    process.stdout.write(HELP);
    return 0;
  }
  if (opts.version) {
    process.stdout.write(`${version()}\n`);
    return 0;
  }
  if (positionals.length === 0) {
    process.stderr.write(HELP);
    return 2;
  }

  const time = oneOf<TimeFormat>('time', opts.time, ['iso', 'ns', 'us', 'ms', 's'], 'iso');
  const integers = oneOf<IntegerFormat>('integers', opts.integers, ['auto', 'string', 'number'], 'auto');
  const layout = oneOf<Layout>('layout', opts.layout, ['points', 'columns'], 'points');
  const filter: FilterOptions = {
    measurements: opts.measurement,
    fields: opts.field,
    keyPrefix: opts.key,
    start: opts.start,
    end: opts.end,
    verifyChecksums: !opts['no-verify'],
  };
  const jsonOpts = { time, integers, layout };
  const files = expandInputs(positionals);

  if (opts.postgres) {
    return loadPostgres(opts.postgres, files, filter, {
      table: opts.table,
      mode: oneOf('mode', opts.mode, ['series', 'points'] as const, 'series'),
      replaceFile: !!opts.replace,
      chunkSize: opts['chunk-size'] ? Number(opts['chunk-size']) : undefined,
      time,
    });
  }
  const multi = files.length > 1;
  const indent = opts.pretty && !opts.ndjson ? 2 : undefined;

  const out: Writable = opts.output ? createWriteStream(opts.output) : process.stdout;
  try {
    if (!opts.ndjson) await write(out, multi ? '{"files":[' : '');
    for (let f = 0; f < files.length; f++) {
      const path = files[f];
      const reader = await openTSMFile(path);
      try {
        if (opts.keys) {
          const keys = reader.matchingKeys(filter).map((k) => ({
            key: k.key,
            measurement: k.measurement,
            tags: k.tags,
            field: k.field,
            type: k.type,
            blocks: k.entries.length,
            minTime: formatTime(k.entries[0].minTime, time),
            maxTime: formatTime(k.entries[k.entries.length - 1].maxTime, time),
          }));
          if (opts.ndjson) {
            for (const k of keys) await write(out, JSON.stringify({ file: path, ...k }) + '\n');
          } else {
            const doc = { file: path, version: reader.version, keyCount: keys.length, keys };
            await write(out, (f > 0 ? ',' : '') + JSON.stringify(doc, null, indent));
          }
          continue;
        }

        if (opts.ndjson) {
          for await (const s of reader.series(filter)) {
            await write(out, JSON.stringify({ file: path, ...seriesToJSON(s, jsonOpts) }) + '\n');
          }
          continue;
        }

        // Stream a single JSON document series by series so memory stays bounded.
        const pad = indent ? '\n  ' : '';
        const c = indent ? ': ' : ':';
        await write(out, `${f > 0 ? ',' : ''}{${pad}"file"${c}${JSON.stringify(path)},${pad}"format"${c}"tsm",${pad}"version"${c}${reader.version},${pad}"series"${c}[`);
        let first = true;
        let seriesCount = 0;
        let pointCount = 0;
        for await (const s of reader.series(filter)) {
          const js = seriesToJSON(s, jsonOpts);
          seriesCount++;
          pointCount += js.count;
          const body = JSON.stringify(js, null, indent);
          const text = indent ? '\n' + body.replace(/^/gm, '    ') : body;
          await write(out, (first ? '' : ',') + text);
          first = false;
        }
        await write(out, `${indent && !first ? '\n  ' : ''}],${pad}"seriesCount"${c}${seriesCount},${pad}"pointCount"${c}${pointCount}${indent ? '\n' : ''}}`);
      } finally {
        await reader.close();
      }
    }
    if (!opts.ndjson) await write(out, (multi ? ']}' : '') + '\n');
  } finally {
    if (out !== process.stdout) {
      out.end();
      await once(out, 'finish');
    }
  }
  return 0;
}

async function loadPostgres(
  url: string,
  files: string[],
  filter: FilterOptions,
  options: Pick<LoadOptions, 'table' | 'mode' | 'replaceFile' | 'chunkSize' | 'time'>,
): Promise<number> {
  const connectionString = url === 'env' ? process.env.DATABASE_URL : url;
  if (!connectionString) throw new Error('--postgres env was given but DATABASE_URL is not set');
  // pg <= 8.23.1 writes decoded NULs into its startup message, which would let a URL
  // smuggle in extra server parameters such as search_path (CVE-2026-142201).
  if (/%00|\0/.test(connectionString)) throw new Error('the Postgres connection string must not contain NUL characters');
  let Client: typeof import('pg').Client;
  try {
    const mod = await import('pg');
    Client = (mod.default ?? mod).Client;
  } catch {
    throw new Error('loading into Postgres needs the "pg" package: npm install pg');
  }
  const client = new Client({ connectionString });
  await client.connect();
  try {
    for (const file of files) {
      const r = await loadTSMIntoPostgres(client, file, { ...filter, ...options });
      process.stderr.write(`${file}: ${r.series} series, ${r.points} points -> ${r.rows} rows in ${r.table}\n`);
    }
  } finally {
    await client.end();
  }
  return 0;
}

main(process.argv.slice(2)).then(
  (code) => {
    process.exitCode = code;
  },
  (err: unknown) => {
    process.stderr.write(`tsm-as-json: ${err instanceof Error ? err.message : String(err)}\n`);
    process.exitCode = 1;
  },
);
