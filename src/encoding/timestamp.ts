import { checkCount, DEFAULT_MAX_POINTS_PER_BLOCK, readUvarint, readUvarintBig, TSMFormatError, view } from './bytes.js';
import { decodeSimple8b } from './simple8b.js';

const UNCOMPRESSED = 0;
const PACKED_SIMPLE = 1;
const RLE = 2;

/** Decodes a TSM timestamp block into int64 nanosecond timestamps. */
export function decodeTimestamps(b: Uint8Array, maxPoints = DEFAULT_MAX_POINTS_PER_BLOCK): bigint[] {
  if (b.length === 0) return [];
  const encoding = b[0] >> 4;
  const div = 10n ** BigInt(b[0] & 0x0f);
  const dv = view(b);
  const out: bigint[] = [];

  switch (encoding) {
    case UNCOMPRESSED: {
      const data = b.subarray(1);
      if (data.length % 8 !== 0) throw new TSMFormatError('raw timestamps are not a multiple of 8 bytes');
      checkCount(data.length / 8, maxPoints, 'timestamps');
      let prev = 0n;
      for (let i = 0; i < data.length; i += 8) {
        const delta = dv.getBigUint64(1 + i);
        prev = i === 0 ? delta : BigInt.asUintN(64, prev + delta);
        out.push(BigInt.asIntN(64, prev));
      }
      return out;
    }
    case PACKED_SIMPLE: {
      if (b.length < 9) throw new TSMFormatError('not enough data for packed timestamps');
      let prev = dv.getBigUint64(1);
      out.push(BigInt.asIntN(64, prev));
      for (const d of decodeSimple8b(b.subarray(9), maxPoints - 1)) {
        prev = BigInt.asUintN(64, prev + d * div);
        out.push(BigInt.asIntN(64, prev));
      }
      return out;
    }
    case RLE: {
      if (b.length < 9) throw new TSMFormatError('not enough data for RLE timestamps');
      const first = dv.getBigUint64(1);
      const [rawDelta, p] = readUvarintBig(b, 9);
      const [count] = readUvarint(b, p);
      checkCount(count, maxPoints, 'timestamps');
      const delta = rawDelta * div;
      for (let i = 0; i < count; i++) {
        out.push(BigInt.asIntN(64, first + BigInt(i) * delta));
      }
      return out;
    }
    default:
      throw new TSMFormatError(`unknown timestamp encoding ${encoding}`);
  }
}
