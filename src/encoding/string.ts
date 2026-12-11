import { checkCount, DEFAULT_MAX_POINTS_PER_BLOCK, readUvarint, TSMFormatError } from './bytes.js';
import { snappyDecode } from './snappy.js';

const utf8 = new TextDecoder('utf-8');

/** Decodes a Snappy-compressed TSM string block. */
export function decodeStrings(b: Uint8Array, maxPoints = DEFAULT_MAX_POINTS_PER_BLOCK): string[] {
  if (b.length === 0) return [];
  const encoding = b[0] >> 4;
  if (encoding !== 1) throw new TSMFormatError(`unknown string encoding ${encoding}`);
  const data = snappyDecode(b.subarray(1));
  const out: string[] = [];
  let i = 0;
  while (i < data.length) {
    const [len, start] = readUvarint(data, i);
    const end = start + len;
    if (end > data.length) throw new TSMFormatError('string block: not enough data for string');
    checkCount(out.length + 1, maxPoints, 'strings');
    out.push(utf8.decode(data.subarray(start, end)));
    i = end;
  }
  return out;
}
