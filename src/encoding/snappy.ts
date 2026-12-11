import { readUvarint, TSMFormatError } from './bytes.js';

/** Decompresses a raw Snappy block (not the framed/streaming format). */
export function snappyDecode(src: Uint8Array, maxLength = 256 * 1024 * 1024): Uint8Array {
  const [length, start] = readUvarint(src, 0);
  // A 3-byte copy element yields at most 64 bytes, so honest data can't expand
  // by more than ~22x. Refuse bigger claims before allocating.
  if (length > (src.length - start) * 22 + 64) throw new TSMFormatError('snappy: declared length is impossible for input size');
  if (length > maxLength) throw new TSMFormatError(`snappy: decoded size ${length} exceeds limit ${maxLength}`);
  const out = new Uint8Array(length);
  let s = start;
  let d = 0;

  while (s < src.length) {
    const tag = src[s++];
    const kind = tag & 3;

    if (kind === 0) {
      let len = tag >> 2;
      if (len >= 60) {
        const extra = len - 59;
        if (s + extra > src.length) throw new TSMFormatError('snappy: truncated literal length');
        len = 0;
        for (let i = 0; i < extra; i++) len += src[s + i] * 2 ** (8 * i);
        s += extra;
      }
      len += 1;
      if (s + len > src.length || d + len > length) throw new TSMFormatError('snappy: literal out of range');
      out.set(src.subarray(s, s + len), d);
      s += len;
      d += len;
      continue;
    }

    let len: number;
    let offset: number;
    if (kind === 1) {
      if (s >= src.length) throw new TSMFormatError('snappy: truncated copy');
      len = 4 + ((tag >> 2) & 7);
      offset = ((tag >> 5) << 8) | src[s++];
    } else if (kind === 2) {
      if (s + 2 > src.length) throw new TSMFormatError('snappy: truncated copy');
      len = (tag >> 2) + 1;
      offset = src[s] | (src[s + 1] << 8);
      s += 2;
    } else {
      if (s + 4 > src.length) throw new TSMFormatError('snappy: truncated copy');
      len = (tag >> 2) + 1;
      offset = (src[s] | (src[s + 1] << 8) | (src[s + 2] << 16)) + src[s + 3] * 2 ** 24;
      s += 4;
    }
    if (offset === 0 || offset > d || d + len > length) throw new TSMFormatError('snappy: copy out of range');
    for (let i = 0; i < len; i++, d++) out[d] = out[d - offset];
  }

  if (d !== length) throw new TSMFormatError('snappy: decoded length mismatch');
  return out;
}
