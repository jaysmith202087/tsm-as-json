import { checkCount, DEFAULT_MAX_POINTS_PER_BLOCK, readUvarint, readUvarintBig, TSMFormatError, view, zigZagDecode } from './bytes.js';
import { decodeSimple8b } from './simple8b.js';

const UNCOMPRESSED = 0;
const SIMPLE = 1;
const RLE = 2;

/** Decodes a TSM integer value block into int64 values. */
export function decodeIntegers(b: Uint8Array, maxPoints = DEFAULT_MAX_POINTS_PER_BLOCK): bigint[] {
  if (b.length === 0) return [];
  const encoding = b[0] >> 4;
  const dv = view(b);
  const out: bigint[] = [];

  switch (encoding) {
    case UNCOMPRESSED: {
      if ((b.length - 1) % 8 !== 0) throw new TSMFormatError('uncompressed integers are not a multiple of 8 bytes');
      checkCount((b.length - 1) / 8, maxPoints, 'integers');
      let prev = 0n;
      for (let i = 1; i < b.length; i += 8) {
        prev = BigInt.asIntN(64, prev + zigZagDecode(dv.getBigUint64(i)));
        out.push(prev);
      }
      return out;
    }
    case SIMPLE: {
      if (b.length < 9) throw new TSMFormatError('not enough data for packed integers');
      let prev = zigZagDecode(dv.getBigUint64(1));
      out.push(prev);
      for (const zz of decodeSimple8b(b.subarray(9), maxPoints - 1)) {
        prev = BigInt.asIntN(64, prev + zigZagDecode(zz));
        out.push(prev);
      }
      return out;
    }
    case RLE: {
      if (b.length < 9) throw new TSMFormatError('not enough data for RLE integers');
      const first = zigZagDecode(dv.getBigUint64(1));
      const [rawDelta, p] = readUvarintBig(b, 9);
      const [repeats] = readUvarint(b, p);
      checkCount(repeats + 1, maxPoints, 'integers');
      const delta = zigZagDecode(rawDelta);
      for (let i = 0; i <= repeats; i++) out.push(BigInt.asIntN(64, first + BigInt(i) * delta));
      return out;
    }
    default:
      throw new TSMFormatError(`unknown integer encoding ${encoding}`);
  }
}

/** Unsigned blocks use the integer encoding; values are reinterpreted as uint64. */
export function decodeUnsigned(b: Uint8Array, maxPoints = DEFAULT_MAX_POINTS_PER_BLOCK): bigint[] {
  return decodeIntegers(b, maxPoints).map((v) => BigInt.asUintN(64, v));
}
