/** Low-level byte helpers shared by the decoders. */

export class TSMFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TSMFormatError';
  }
}

/** Default cap on points decoded from one block. InfluxDB writes at most 1000 by default. */
export const DEFAULT_MAX_POINTS_PER_BLOCK = 1_000_000;

export function checkCount(n: number, max: number, what: string): void {
  if (n > max) throw new TSMFormatError(`${what}: ${n} points exceeds the limit of ${max} per block`);
}

export function view(b: Uint8Array): DataView {
  return new DataView(b.buffer, b.byteOffset, b.byteLength);
}

/** Reads an unsigned LEB128 varint that is known to fit in a JS number (lengths, counts). */
export function readUvarint(b: Uint8Array, pos: number): [value: number, next: number] {
  let result = 0;
  let mul = 1;
  for (let i = 0; i < 10; i++) {
    if (pos + i >= b.length) throw new TSMFormatError('truncated varint');
    const byte = b[pos + i];
    result += (byte & 0x7f) * mul;
    if ((byte & 0x80) === 0) {
      if (!Number.isSafeInteger(result)) throw new TSMFormatError('varint too large');
      return [result, pos + i + 1];
    }
    mul *= 128;
  }
  throw new TSMFormatError('varint overflows 64 bits');
}

/** Reads an unsigned LEB128 varint as a 64-bit bigint. */
export function readUvarintBig(b: Uint8Array, pos: number): [value: bigint, next: number] {
  let result = 0n;
  let shift = 0n;
  for (let i = 0; i < 10; i++) {
    if (pos + i >= b.length) throw new TSMFormatError('truncated varint');
    const byte = b[pos + i];
    result |= BigInt(byte & 0x7f) << shift;
    if ((byte & 0x80) === 0) return [BigInt.asUintN(64, result), pos + i + 1];
    shift += 7n;
  }
  throw new TSMFormatError('varint overflows 64 bits');
}

/** ZigZag decoding of a uint64 into an int64. */
export function zigZagDecode(v: bigint): bigint {
  return BigInt.asIntN(64, (v >> 1n) ^ -(v & 1n));
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[i] = c >>> 0;
  }
  return t;
})();

/** CRC-32 (IEEE), the checksum InfluxDB stores in front of every TSM block. */
export function crc32(b: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = CRC_TABLE[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
