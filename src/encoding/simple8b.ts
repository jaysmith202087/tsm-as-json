import { checkCount, DEFAULT_MAX_POINTS_PER_BLOCK, TSMFormatError, view } from './bytes.js';

// selector -> [values per word, bits per value]; selectors 0 and 1 are runs of 1s.
const SELECTORS: ReadonlyArray<readonly [number, number]> = [
  [240, 0], [120, 0], [60, 1], [30, 2], [20, 3], [15, 4], [12, 5], [10, 6],
  [8, 7], [7, 8], [6, 10], [5, 12], [4, 15], [3, 20], [2, 30], [1, 60],
];

/**
 * Decodes a sequence of big-endian simple8b words (as written by
 * github.com/jwilder/encoding/simple8b) into uint64 values.
 */
export function decodeSimple8b(b: Uint8Array, maxValues = DEFAULT_MAX_POINTS_PER_BLOCK): bigint[] {
  if (b.length % 8 !== 0) throw new TSMFormatError('simple8b data is not a multiple of 8 bytes');
  const dv = view(b);
  const out: bigint[] = [];
  for (let off = 0; off < b.length; off += 8) {
    const hiWord = dv.getUint32(off);
    const lo = dv.getUint32(off + 4);
    const sel = hiWord >>> 28;
    const hi = hiWord & 0x0fffffff; // payload bits 32..59
    const [n, bits] = SELECTORS[sel];
    checkCount(out.length + n, maxValues, 'simple8b');
    if (bits === 0) {
      for (let i = 0; i < n; i++) out.push(1n);
      continue;
    }
    if (bits === 60) {
      out.push((BigInt(hi) << 32n) | BigInt(lo));
      continue;
    }
    const mask = 2 ** bits;
    for (let i = 0; i < n; i++) {
      const start = i * bits;
      let v: number;
      if (start + bits <= 32) {
        v = Math.floor(lo / 2 ** start) % mask;
      } else if (start >= 32) {
        v = Math.floor(hi / 2 ** (start - 32)) % mask;
      } else {
        const lowPart = Math.floor(lo / 2 ** start); // 32 - start bits
        const highBits = start + bits - 32;
        const highPart = hi % 2 ** highBits;
        v = lowPart + highPart * 2 ** (32 - start);
      }
      out.push(BigInt(v));
    }
  }
  return out;
}
