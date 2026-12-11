import type { FieldType, FieldValue } from './block.js';
import { TSMReader, type BlobLike, type ByteSource, type FilterOptions, type SeriesData } from './reader.js';

export type TimeFormat = 'iso' | 'ns' | 'us' | 'ms' | 's';
export type IntegerFormat = 'auto' | 'string' | 'number';
export type Layout = 'points' | 'columns';

export interface JSONOptions {
  /**
   * How timestamps are written:
   * - `iso` (default): RFC 3339 string with full nanosecond precision, e.g. `2025-12-11T00:00:00.000000001Z`
   * - `ns`: nanoseconds as a string (exact)
   * - `us` / `ms` / `s`: numbers in that unit (may be fractional)
   */
  time?: TimeFormat;
  /**
   * How integer and unsigned values are written:
   * - `auto` (default): a number when it is a safe integer, otherwise a string
   * - `string`: always a string (exact)
   * - `number`: always a number (may lose precision beyond 2^53)
   */
  integers?: IntegerFormat;
  /** `points` (default): `[{ time, value }]`; `columns`: `{ times: [], values: [] }`. */
  layout?: Layout;
}

export type JSONValue = number | string | boolean | null;

export interface JSONSeries {
  key: string;
  measurement: string;
  tags: Record<string, string>;
  field: string;
  type: FieldType;
  count: number;
  points?: Array<{ time: string | number; value: JSONValue }>;
  times?: Array<string | number>;
  values?: JSONValue[];
}

export interface JSONDocument {
  format: 'tsm';
  version: number;
  seriesCount: number;
  pointCount: number;
  series: JSONSeries[];
}

const NS_PER_MS = 1_000_000n;

/** Formats int64 nanoseconds as RFC 3339 with nanosecond precision (trailing zeros trimmed). */
export function formatISO(ns: bigint): string {
  let ms = ns / NS_PER_MS;
  let rem = ns % NS_PER_MS;
  if (rem < 0n) {
    rem += NS_PER_MS;
    ms -= 1n;
  }
  const iso = new Date(Number(ms)).toISOString(); // YYYY-MM-DDTHH:mm:ss.sssZ
  const head = iso.slice(0, -5); // drop ".sssZ"
  const frac = (iso.slice(-4, -1) + rem.toString().padStart(6, '0')).replace(/0+$/, '');
  return frac ? `${head}.${frac}Z` : `${head}Z`;
}

export function formatTime(ns: bigint, format: TimeFormat = 'iso'): string | number {
  switch (format) {
    case 'iso':
      return formatISO(ns);
    case 'ns':
      return ns.toString();
    case 'us':
      return Number(ns) / 1e3;
    case 'ms':
      return Number(ns) / 1e6;
    case 's':
      return Number(ns) / 1e9;
  }
}

export function formatValue(v: FieldValue, integers: IntegerFormat = 'auto'): JSONValue {
  if (typeof v === 'bigint') {
    if (integers === 'string') return v.toString();
    const n = Number(v);
    if (integers === 'number' || Number.isSafeInteger(n)) return n;
    return v.toString();
  }
  if (typeof v === 'number' && !Number.isFinite(v)) {
    return Number.isNaN(v) ? 'NaN' : v > 0 ? 'Infinity' : '-Infinity';
  }
  return v;
}

/** Converts decoded series data into a JSON-safe object. */
export function seriesToJSON(s: SeriesData, options: JSONOptions = {}): JSONSeries {
  const { time = 'iso', integers = 'auto', layout = 'points' } = options;
  const out: JSONSeries = {
    key: s.key,
    measurement: s.measurement,
    tags: s.tags,
    field: s.field,
    type: s.type,
    count: s.times.length,
  };
  if (layout === 'columns') {
    out.times = s.times.map((t) => formatTime(t, time));
    out.values = s.values.map((v) => formatValue(v, integers));
  } else {
    out.points = s.times.map((t, i) => ({ time: formatTime(t, time), value: formatValue(s.values[i], integers) }));
  }
  return out;
}

export type TSMToJSONOptions = JSONOptions & FilterOptions;

/** Reads a whole TSM file (bytes or a ByteSource) into a JSON-safe document. */
export async function tsmToJSON(
  input: Uint8Array | ArrayBuffer | ByteSource | BlobLike | TSMReader,
  options: TSMToJSONOptions = {},
): Promise<JSONDocument> {
  const reader = input instanceof TSMReader ? input : await TSMReader.open(input);
  const series: JSONSeries[] = [];
  let pointCount = 0;
  for await (const s of reader.series(options)) {
    const js = seriesToJSON(s, options);
    pointCount += js.count;
    series.push(js);
  }
  return { format: 'tsm', version: reader.version, seriesCount: series.length, pointCount, series };
}

/** Convenience: `tsmToJSON` followed by `JSON.stringify`. */
export async function tsmToJSONString(
  input: Uint8Array | ArrayBuffer | ByteSource | BlobLike | TSMReader,
  options: TSMToJSONOptions & { pretty?: boolean } = {},
): Promise<string> {
  const doc = await tsmToJSON(input, options);
  return JSON.stringify(doc, null, options.pretty ? 2 : undefined);
}
