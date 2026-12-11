import { blockTypeName, decodeBlock, type FieldType, type FieldValue } from './block.js';
import { crc32, TSMFormatError, view } from './encoding/bytes.js';
import { parseKey, type ParsedKey } from './key.js';

export const MAGIC = 0x16d116d1;
export const VERSION = 1;
const HEADER_SIZE = 5;
const FOOTER_SIZE = 8;
const INDEX_ENTRY_SIZE = 28;

/** Random-access byte source, so large files never need to be loaded whole. */
export interface ByteSource {
  readonly size: number;
  read(offset: number, length: number): Promise<Uint8Array>;
  close?(): Promise<void> | void;
}

export function bytesSource(bytes: Uint8Array): ByteSource {
  return {
    size: bytes.length,
    async read(offset, length) {
      if (offset < 0 || offset + length > bytes.length) {
        throw new TSMFormatError(`read past end of data (${offset}+${length} > ${bytes.length})`);
      }
      return bytes.subarray(offset, offset + length);
    },
  };
}

/** Anything with Blob's `size` and `slice()`, e.g. a browser `File` from an `<input type="file">`. */
export interface BlobLike {
  readonly size: number;
  slice(start?: number, end?: number): { arrayBuffer(): Promise<ArrayBuffer> };
}

/**
 * A {@link ByteSource} over a `Blob`/`File`. Only the index and the blocks you
 * ask for are read, so large files work in the browser without loading them whole.
 */
export function blobSource(blob: BlobLike): ByteSource {
  return {
    size: blob.size,
    async read(offset, length) {
      if (offset < 0 || offset + length > blob.size) {
        throw new TSMFormatError(`read past end of data (${offset}+${length} > ${blob.size})`);
      }
      return new Uint8Array(await blob.slice(offset, offset + length).arrayBuffer());
    },
  };
}

export interface IndexEntry {
  minTime: bigint;
  maxTime: bigint;
  /** File offset of the block's CRC32 prefix. */
  offset: number;
  /** Size in bytes, including the 4-byte CRC32. */
  size: number;
}

export interface KeyInfo extends ParsedKey {
  key: string;
  type: FieldType;
  entries: IndexEntry[];
}

export interface SeriesData extends KeyInfo {
  /** Nanosecond Unix timestamps (int64). */
  times: bigint[];
  values: FieldValue[];
}

export type TimeInput = bigint | number | string | Date;

export interface ReadOptions {
  /** Inclusive lower bound (ns as bigint/number, ISO string, numeric string, or Date). */
  start?: TimeInput;
  /** Inclusive upper bound. */
  end?: TimeInput;
  /** Verify each block's CRC32 (default true). */
  verifyChecksums?: boolean;
  /** Refuse blocks claiming more points than this (default 1,000,000). */
  maxPointsPerBlock?: number;
}

export interface FilterOptions extends ReadOptions {
  /** Only include these measurements. */
  measurements?: string[];
  /** Only include keys starting with this prefix. */
  keyPrefix?: string;
  /** Only include these field names. */
  fields?: string[];
  /** Custom predicate applied after the other filters. */
  filter?: (info: KeyInfo) => boolean;
}

/** Converts user input into int64 nanoseconds. */
export function toNanos(t: TimeInput): bigint {
  if (typeof t === 'bigint') return t;
  if (t instanceof Date) return BigInt(t.getTime()) * 1_000_000n;
  if (typeof t === 'number') {
    if (!Number.isFinite(t)) throw new RangeError(`invalid time ${t}`);
    return BigInt(Math.trunc(t));
  }
  const s = t.trim();
  if (s.length > 64) throw new RangeError('time string is too long');
  if (/^-?\d+$/.test(s)) return BigInt(s);
  // ISO 8601 with optional sub-millisecond digits.
  const m = /^(.*?)(?:\.(\d+))?(Z|[+-]\d{2}:?\d{2})?$/i.exec(s);
  const base = m ? `${m[1]}${m[3] ?? 'Z'}` : s;
  const ms = Date.parse(base);
  if (Number.isNaN(ms)) throw new RangeError(`cannot parse time "${t}"`);
  const frac = m?.[2] ? BigInt(m[2].padEnd(9, '0').slice(0, 9)) : 0n;
  return BigInt(ms) * 1_000_000n + frac;
}

const utf8 = new TextDecoder('utf-8');

function isByteSource(x: unknown): x is ByteSource {
  return typeof x === 'object' && x !== null && typeof (x as ByteSource).read === 'function';
}

/** Accepts bytes, an ArrayBuffer, a Blob/File, or a ByteSource. */
export function toSource(input: Uint8Array | ArrayBuffer | ByteSource | BlobLike): ByteSource {
  // Realm-safe checks: instanceof fails for typed arrays from jsdom, iframes or workers.
  if (ArrayBuffer.isView(input)) return bytesSource(new Uint8Array(input.buffer, input.byteOffset, input.byteLength));
  const tag = Object.prototype.toString.call(input);
  if (tag === '[object ArrayBuffer]' || tag === '[object SharedArrayBuffer]') return bytesSource(new Uint8Array(input as ArrayBuffer));
  if (isByteSource(input)) return input;
  if (typeof (input as BlobLike).slice === 'function') return blobSource(input as BlobLike);
  throw new TypeError('expected Uint8Array, ArrayBuffer, Blob/File or ByteSource');
}

/** Reads InfluxDB TSM (tsm1, version 1) files. */
export class TSMReader {
  private readonly index = new Map<string, KeyInfo>();

  private constructor(
    private readonly source: ByteSource,
    readonly version: number,
    readonly indexOffset: number,
  ) {}

  /** Opens a TSM file from bytes or any {@link ByteSource} and loads its index. */
  static async open(input: Uint8Array | ArrayBuffer | ByteSource | BlobLike): Promise<TSMReader> {
    const source = toSource(input);
    if (source.size < HEADER_SIZE + FOOTER_SIZE) throw new TSMFormatError('file too small to be a TSM file');

    const header = view(await source.read(0, HEADER_SIZE));
    const magic = header.getUint32(0);
    if (magic !== MAGIC) {
      throw new TSMFormatError(`not a TSM file (magic 0x${magic.toString(16)}, expected 0x16d116d1)`);
    }
    const version = header.getUint8(4);
    if (version !== VERSION) throw new TSMFormatError(`unsupported TSM version ${version}`);

    const footer = view(await source.read(source.size - FOOTER_SIZE, FOOTER_SIZE));
    const indexOffset = Number(footer.getBigUint64(0));
    const indexEnd = source.size - FOOTER_SIZE;
    if (indexOffset < HEADER_SIZE || indexOffset > indexEnd) {
      throw new TSMFormatError(`invalid index offset ${indexOffset}`);
    }

    const reader = new TSMReader(source, version, indexOffset);
    reader.parseIndex(await source.read(indexOffset, indexEnd - indexOffset));
    return reader;
  }

  private parseIndex(b: Uint8Array): void {
    const dv = view(b);
    let i = 0;
    while (i < b.length) {
      if (i + 2 > b.length) throw new TSMFormatError('index: truncated key length');
      const keyLen = dv.getUint16(i);
      i += 2;
      if (i + keyLen + 3 > b.length) throw new TSMFormatError('index: truncated key');
      const key = utf8.decode(b.subarray(i, i + keyLen));
      i += keyLen;
      const type = blockTypeName(dv.getUint8(i));
      const count = dv.getUint16(i + 1);
      i += 3;
      if (i + count * INDEX_ENTRY_SIZE > b.length) throw new TSMFormatError('index: truncated entries');
      const entries: IndexEntry[] = [];
      for (let e = 0; e < count; e++, i += INDEX_ENTRY_SIZE) {
        const entry = {
          minTime: dv.getBigInt64(i),
          maxTime: dv.getBigInt64(i + 8),
          offset: Number(dv.getBigUint64(i + 16)),
          size: dv.getUint32(i + 24),
        };
        // Blocks must sit between the header and the index; this also stops a
        // crafted size from triggering a huge read/allocation.
        if (entry.size < 5 || entry.offset < HEADER_SIZE || entry.offset + entry.size > this.indexOffset) {
          throw new TSMFormatError(`index: block for "${key}" points outside the data section`);
        }
        if (entry.minTime > entry.maxTime) throw new TSMFormatError(`index: block for "${key}" has minTime > maxTime`);
        entries.push(entry);
      }
      this.index.set(key, { key, type, entries, ...parseKey(key) });
    }
  }

  /** All TSM keys (`series#!~#field`) in file order (sorted). */
  keys(): string[] {
    return [...this.index.keys()];
  }

  /** Index information for every key. */
  keyInfos(): KeyInfo[] {
    return [...this.index.values()];
  }

  info(key: string): KeyInfo | undefined {
    return this.index.get(key);
  }

  get keyCount(): number {
    return this.index.size;
  }

  /** Time range covered by the whole file, from the index. */
  timeRange(): { min: bigint; max: bigint } | undefined {
    let min: bigint | undefined;
    let max: bigint | undefined;
    for (const { entries } of this.index.values()) {
      for (const e of entries) {
        if (min === undefined || e.minTime < min) min = e.minTime;
        if (max === undefined || e.maxTime > max) max = e.maxTime;
      }
    }
    return min === undefined || max === undefined ? undefined : { min, max };
  }

  /** Decodes every point of one key. */
  async readSeries(key: string, options: ReadOptions = {}): Promise<SeriesData> {
    const info = this.index.get(key);
    if (!info) throw new Error(`key not found: ${key}`);
    const start = options.start === undefined ? undefined : toNanos(options.start);
    const end = options.end === undefined ? undefined : toNanos(options.end);
    const verify = options.verifyChecksums ?? true;

    let times: bigint[] = [];
    let values: FieldValue[] = [];
    let sorted = true;
    for (const entry of info.entries) {
      if (start !== undefined && entry.maxTime < start) continue;
      if (end !== undefined && entry.minTime > end) continue;
      const raw = await this.source.read(entry.offset, entry.size);
      if (raw.length < 5) throw new TSMFormatError(`block for ${key} is too small`);
      const block = raw.subarray(4);
      if (verify) {
        const expected = view(raw).getUint32(0);
        const actual = crc32(block);
        if (expected !== actual) {
          throw new TSMFormatError(`checksum mismatch for block of ${key} at offset ${entry.offset}`);
        }
      }
      const decoded = decodeBlock(block, { maxPointsPerBlock: options.maxPointsPerBlock });
      for (let i = 0; i < decoded.times.length; i++) {
        const t = decoded.times[i];
        if (start !== undefined && t < start) continue;
        if (end !== undefined && t > end) continue;
        if (sorted && times.length > 0 && t <= times[times.length - 1]) sorted = false;
        times.push(t);
        values.push(decoded.values[i]);
      }
    }

    if (!sorted) {
      // Overlapping blocks: order by time and keep the last-written value per timestamp.
      const order = times.map((_, i) => i).sort((a, b) => (times[a] < times[b] ? -1 : times[a] > times[b] ? 1 : a - b));
      const t2: bigint[] = [];
      const v2: FieldValue[] = [];
      for (const idx of order) {
        if (t2.length > 0 && t2[t2.length - 1] === times[idx]) {
          v2[v2.length - 1] = values[idx];
        } else {
          t2.push(times[idx]);
          v2.push(values[idx]);
        }
      }
      times = t2;
      values = v2;
    }
    return { ...info, times, values };
  }

  /** Keys matching the given filters. */
  matchingKeys(options: FilterOptions = {}): KeyInfo[] {
    const measurements = options.measurements && new Set(options.measurements);
    const fields = options.fields && new Set(options.fields);
    return this.keyInfos().filter(
      (info) =>
        (!measurements || measurements.has(info.measurement)) &&
        (!fields || fields.has(info.field)) &&
        (!options.keyPrefix || info.key.startsWith(options.keyPrefix)) &&
        (!options.filter || options.filter(info)),
    );
  }

  /** Iterates over decoded series one at a time (memory friendly). */
  async *series(options: FilterOptions = {}): AsyncGenerator<SeriesData> {
    for (const info of this.matchingKeys(options)) {
      const s = await this.readSeries(info.key, options);
      if (s.times.length > 0 || (options.start === undefined && options.end === undefined)) yield s;
    }
  }

  async close(): Promise<void> {
    await this.source.close?.();
  }
}
