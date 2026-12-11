import { checkCount, DEFAULT_MAX_POINTS_PER_BLOCK, readUvarint, TSMFormatError } from './bytes.js';

/** Decodes a bit-packed TSM boolean block. */
export function decodeBooleans(b: Uint8Array, maxPoints = DEFAULT_MAX_POINTS_PER_BLOCK): boolean[] {
  if (b.length === 0) return [];
  const encoding = b[0] >> 4;
  if (encoding !== 1) throw new TSMFormatError(`unknown boolean encoding ${encoding}`);
  const [count, start] = readUvarint(b, 1);
  const bits = b.subarray(start);
  const n = Math.min(count, bits.length * 8);
  checkCount(n, maxPoints, 'booleans');
  const out = new Array<boolean>(n);
  for (let i = 0; i < n; i++) out[i] = ((bits[i >> 3] >> (7 - (i & 7))) & 1) === 1;
  return out;
}
