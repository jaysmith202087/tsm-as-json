/**
 * Load TSM files into PostgreSQL as JSONB.
 *
 * Works with any client that has `query(text, values)`, e.g. a `pg` Client or
 * Pool, or PGlite. `pg` is an optional peer dependency; this module never
 * imports it.
 */
import type { FieldValue } from './block.js';
import { formatISO, formatValue, type TimeFormat } from './json.js';
import { openTSMFile } from './node.js';
import { TSMReader, type BlobLike, type ByteSource, type FilterOptions, type SeriesData } from './reader.js';

export interface Queryable {
  query(text: string, values?: unknown[]): Promise<unknown>;
}

interface PoolLike extends Queryable {
  connect(): Promise<Queryable & { release(err?: unknown): void }>;
  totalCount: number;
}

export type LoadMode = 'series' | 'points';

export interface LoadOptions extends FilterOptions {
  /** Target table, optionally schema-qualified (default `tsm_series` or `tsm_points`). */
  table?: string;
  /**
   * - `series` (default): one row per series (split into chunks), points stored as a JSONB array
   * - `points`: one row per point with a JSONB `value`
   */
  mode?: LoadMode;
  /** Run `CREATE TABLE IF NOT EXISTS` plus indexes first (default true). */
  createTable?: boolean;
  /** Delete existing rows for the same `file` label before loading (default false). */
  replaceFile?: boolean;
  /** Label stored in the `file` column. Defaults to the path, or `null` for bytes. */
  fileLabel?: string;
  /** Series mode: max points per row (default 10000). */
  chunkSize?: number;
  /** Rows per INSERT statement (default: 1000 series rows, 5000 point rows). */
  batchSize?: number;
  /** Time format inside the JSONB points array in series mode (default `iso`). */
  time?: TimeFormat;
  /** Wrap the load in a transaction (default true). */
  transaction?: boolean;
  /** Called after each INSERT with running totals. */
  onProgress?: (p: LoadResult) => void;
}

export interface LoadResult {
  table: string;
  mode: LoadMode;
  series: number;
  points: number;
  rows: number;
}

/** Quotes a possibly schema-qualified identifier: `my schema.t` → `"my schema"."t"`. */
export function quoteIdent(name: string): string {
  if (!name) throw new Error('table name must not be empty');
  if (name.includes('\u0000')) throw new Error('table name must not contain NUL characters');
  return name
    .split('.')
    .map((part) => `"${part.replace(/"/g, '""')}"`)
    .join('.');
}

function indexName(table: string, suffix: string): string {
  const base = table.split('.').pop()!.replace(/[^A-Za-z0-9_]/g, '_');
  return `"${`${base}_${suffix}`.slice(0, 63)}"`;
}

/** SQL statements that create the table and its indexes for a mode. */
export function createTableSQL(mode: LoadMode, table = defaultTable(mode)): string[] {
  const t = quoteIdent(table);
  const parts = table.split('.');
  const schema = parts.length > 1 ? [`CREATE SCHEMA IF NOT EXISTS ${quoteIdent(parts.slice(0, -1).join('.'))}`] : [];
  return [...schema, ...tableSQL(mode, table, t)];
}

function tableSQL(mode: LoadMode, table: string, t: string): string[] {
  if (mode === 'points') {
    return [
      `CREATE TABLE IF NOT EXISTS ${t} (
  id          bigserial PRIMARY KEY,
  file        text,
  key         text        NOT NULL,
  measurement text        NOT NULL,
  tags        jsonb       NOT NULL DEFAULT '{}'::jsonb,
  field       text        NOT NULL,
  type        text        NOT NULL,
  time        timestamptz NOT NULL,
  time_ns     bigint      NOT NULL,
  value       jsonb,
  loaded_at   timestamptz NOT NULL DEFAULT now()
)`,
      `CREATE INDEX IF NOT EXISTS ${indexName(table, 'mft_idx')} ON ${t} (measurement, field, time_ns)`,
      `CREATE INDEX IF NOT EXISTS ${indexName(table, 'tags_idx')} ON ${t} USING gin (tags)`,
      `CREATE INDEX IF NOT EXISTS ${indexName(table, 'file_idx')} ON ${t} (file)`,
    ];
  }
  return [
    `CREATE TABLE IF NOT EXISTS ${t} (
  id          bigserial PRIMARY KEY,
  file        text,
  key         text        NOT NULL,
  measurement text        NOT NULL,
  tags        jsonb       NOT NULL DEFAULT '{}'::jsonb,
  field       text        NOT NULL,
  type        text        NOT NULL,
  chunk       integer     NOT NULL DEFAULT 0,
  point_count integer     NOT NULL,
  min_time    timestamptz,
  max_time    timestamptz,
  min_time_ns bigint,
  max_time_ns bigint,
  points      jsonb       NOT NULL,
  loaded_at   timestamptz NOT NULL DEFAULT now()
)`,
    `CREATE INDEX IF NOT EXISTS ${indexName(table, 'mf_idx')} ON ${t} (measurement, field, min_time_ns)`,
    `CREATE INDEX IF NOT EXISTS ${indexName(table, 'tags_idx')} ON ${t} USING gin (tags)`,
    `CREATE INDEX IF NOT EXISTS ${indexName(table, 'file_idx')} ON ${t} (file)`,
  ];
}

function defaultTable(mode: LoadMode): string {
  return mode === 'points' ? 'tsm_points' : 'tsm_series';
}

/**
 * JSON text for a value. Integers are written as exact JSON numbers: Postgres
 * stores jsonb numbers as `numeric`, so int64/uint64 survive with no rounding.
 */
export function valueToJSONText(v: FieldValue): string {
  if (typeof v === 'bigint') return v.toString();
  if (typeof v === 'string') return JSON.stringify(pgSafe(v));
  return JSON.stringify(formatValue(v));
}

/**
 * Postgres `text` and `jsonb` cannot hold U+0000, so NUL characters are
 * replaced with U+FFFD rather than failing the whole load.
 */
export function pgSafe(s: string): string;
export function pgSafe(s: string | null): string | null;
export function pgSafe(s: string | null): string | null {
  return s !== null && s.includes('\u0000') ? s.replace(/\u0000/g, '\uFFFD') : s;
}

function tagsJSON(tags: Record<string, string>): string {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(tags)) {
    Object.defineProperty(out, pgSafe(k), { value: pgSafe(v), enumerable: true, writable: true, configurable: true });
  }
  return JSON.stringify(out);
}

function pointsJSONText(s: SeriesData, from: number, to: number, time: TimeFormat): string {
  const parts: string[] = [];
  for (let i = from; i < to; i++) {
    const t = s.times[i];
    const tj =
      time === 'iso' ? JSON.stringify(formatISO(t))
      : time === 'ns' ? JSON.stringify(t.toString())
      : String(Number(t) / (time === 'us' ? 1e3 : time === 'ms' ? 1e6 : 1e9));
    parts.push(`{"time":${tj},"value":${valueToJSONText(s.values[i])}}`);
  }
  return `[${parts.join(',')}]`;
}

/** Postgres timestamptz only has microseconds; ISO with ns is accepted and rounded. */
function pgTime(ns: bigint): string {
  return formatISO(ns);
}

async function insertRows(db: Queryable, table: string, columns: string[], casts: string[], rows: unknown[][]): Promise<void> {
  if (rows.length === 0) return;
  const values: unknown[] = [];
  const tuples = rows.map((row) => {
    const ph = row.map((v, i) => {
      values.push(v);
      return `$${values.length}${casts[i]}`;
    });
    return `(${ph.join(',')})`;
  });
  await db.query(`INSERT INTO ${quoteIdent(table)} (${columns.join(',')}) VALUES ${tuples.join(',')}`, values);
}

const SERIES_COLS = ['file', 'key', 'measurement', 'tags', 'field', 'type', 'chunk', 'point_count', 'min_time', 'max_time', 'min_time_ns', 'max_time_ns', 'points'];
const SERIES_CASTS = ['', '', '', '::jsonb', '', '', '::int', '::int', '::timestamptz', '::timestamptz', '::bigint', '::bigint', '::jsonb'];
const POINT_COLS = ['file', 'key', 'measurement', 'tags', 'field', 'type', 'time', 'time_ns', 'value'];
const POINT_CASTS = ['', '', '', '::jsonb', '', '', '::timestamptz', '::bigint', '::jsonb'];

function isPool(db: Queryable): db is PoolLike {
  return typeof (db as PoolLike).connect === 'function' && typeof (db as PoolLike).totalCount === 'number';
}

/**
 * Loads one TSM file (path, bytes, ByteSource or open TSMReader) into Postgres.
 *
 * ```ts
 * import pg from 'pg';
 * import { loadTSMIntoPostgres } from 'tsm-as-json/postgres';
 * const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
 * await loadTSMIntoPostgres(pool, '000000001-000000001.tsm', { mode: 'points' });
 * ```
 */
export async function loadTSMIntoPostgres(
  db: Queryable,
  input: string | Uint8Array | ArrayBuffer | ByteSource | BlobLike | TSMReader,
  options: LoadOptions = {},
): Promise<LoadResult> {
  const mode = options.mode ?? 'series';
  if (mode !== 'series' && mode !== 'points') throw new Error(`unknown mode ${String(mode)}`);
  const table = options.table ?? defaultTable(mode);
  const chunkSize = Math.max(1, options.chunkSize ?? 10_000);
  const batchSize = Math.max(1, options.batchSize ?? (mode === 'points' ? 5000 : 1000));
  const time = options.time ?? 'iso';
  const file = pgSafe(options.fileLabel ?? (typeof input === 'string' ? input : null));

  const ownsReader = !(input instanceof TSMReader);
  const reader =
    input instanceof TSMReader ? input
    : typeof input === 'string' ? await openTSMFile(input)
    : await TSMReader.open(input);

  // A Pool hands each query to any connection, so take one for the transaction.
  const pooled = isPool(db) ? await db.connect() : undefined;
  const conn: Queryable = pooled ?? db;
  const useTx = options.transaction ?? true;
  const result: LoadResult = { table, mode, series: 0, points: 0, rows: 0 };

  try {
    if (useTx) await conn.query('BEGIN');
    if (options.createTable ?? true) {
      for (const sql of createTableSQL(mode, table)) await conn.query(sql);
    }
    if (options.replaceFile) {
      await conn.query(`DELETE FROM ${quoteIdent(table)} WHERE file IS NOT DISTINCT FROM $1`, [file]);
    }

    let batch: unknown[][] = [];
    const flush = async () => {
      if (batch.length === 0) return;
      if (mode === 'points') await insertRows(conn, table, POINT_COLS, POINT_CASTS, batch);
      else await insertRows(conn, table, SERIES_COLS, SERIES_CASTS, batch);
      result.rows += batch.length;
      batch = [];
      options.onProgress?.({ ...result });
    };

    for await (const s of reader.series(options)) {
      result.series++;
      result.points += s.times.length;
      const tags = tagsJSON(s.tags);
      const key = pgSafe(s.key);
      const measurement = pgSafe(s.measurement);
      const field = pgSafe(s.field);
      if (mode === 'points') {
        for (let i = 0; i < s.times.length; i++) {
          batch.push([file, key, measurement, tags, field, s.type, pgTime(s.times[i]), s.times[i].toString(), valueToJSONText(s.values[i])]);
          if (batch.length >= batchSize) await flush();
        }
      } else {
        const n = s.times.length;
        for (let from = 0, chunk = 0; from < n || (n === 0 && chunk === 0); from += chunkSize, chunk++) {
          const to = Math.min(n, from + chunkSize);
          const minT = n ? s.times[from] : undefined;
          const maxT = n ? s.times[to - 1] : undefined;
          batch.push([
            file, key, measurement, tags, field, s.type, chunk, to - from,
            minT === undefined ? null : pgTime(minT),
            maxT === undefined ? null : pgTime(maxT),
            minT?.toString() ?? null,
            maxT?.toString() ?? null,
            pointsJSONText(s, from, to, time),
          ]);
          if (batch.length >= batchSize) await flush();
          if (n === 0) break;
        }
      }
    }
    await flush();
    if (useTx) await conn.query('COMMIT');
    return result;
  } catch (err) {
    if (useTx) await conn.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    pooled?.release();
    if (ownsReader) await reader.close();
  }
}

/** Loads several files one after another (each in its own transaction). */
export async function loadTSMFilesIntoPostgres(
  db: Queryable,
  paths: string[],
  options: LoadOptions = {},
): Promise<LoadResult> {
  const total: LoadResult = { table: options.table ?? defaultTable(options.mode ?? 'series'), mode: options.mode ?? 'series', series: 0, points: 0, rows: 0 };
  for (const path of paths) {
    const r = await loadTSMIntoPostgres(db, path, options);
    total.series += r.series;
    total.points += r.points;
    total.rows += r.rows;
  }
  return total;
}
