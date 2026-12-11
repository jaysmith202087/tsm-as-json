import { checkCount, DEFAULT_MAX_POINTS_PER_BLOCK, TSMFormatError } from './bytes.js';

/** Bit pattern Go's math.NaN() produces; InfluxDB uses it as the end-of-stream marker. */
const UVNAN = 0x7ff8000000000001n;

class BitReader {
  private pos = 0;
  private readonly end: number;
  constructor(private readonly b: Uint8Array, startByte: number) {
    this.pos = startByte * 8;
    this.end = b.length * 8;
  }

  bit(): number {
    if (this.pos >= this.end) throw new TSMFormatError('float block ended unexpectedly');
    const p = this.pos++;
    return (this.b[p >> 3] >> (7 - (p & 7))) & 1;
  }

  /** Reads up to 32 bits as a non-negative number. */
  num(n: number): number {
    if (this.pos + n > this.end) throw new TSMFormatError('float block ended unexpectedly');
    let acc = 0;
    while (n > 0) {
      const p = this.pos;
      const avail = 8 - (p & 7);
      const take = avail < n ? avail : n;
      const bits = (this.b[p >> 3] >> (avail - take)) & ((1 << take) - 1);
      acc = acc * (1 << take) + bits;
      this.pos += take;
      n -= take;
    }
    return acc;
  }

  /** Reads up to 64 bits as a bigint. */
  big(n: number): bigint {
    if (n <= 32) return BigInt(this.num(n));
    const hiBits = n - 32;
    const hi = this.num(hiBits);
    const lo = this.num(32);
    return (BigInt(hi) << 32n) | BigInt(lo);
  }
}

const scratch = new DataView(new ArrayBuffer(8));
function toFloat(bits: bigint): number {
  scratch.setBigUint64(0, bits);
  return scratch.getFloat64(0);
}

/** Decodes a Gorilla (XOR) compressed TSM float block. */
export function decodeFloats(b: Uint8Array, maxPoints = DEFAULT_MAX_POINTS_PER_BLOCK): number[] {
  if (b.length === 0) return [];
  const encoding = b[0] >> 4;
  if (encoding !== 1) throw new TSMFormatError(`unknown float encoding ${encoding}`);
  const br = new BitReader(b, 1);
  const out: number[] = [];

  let val = br.big(64);
  if (val === UVNAN) return out;
  out.push(toFloat(val));

  let leading = 0;
  let trailing = 0;
  for (;;) {
    checkCount(out.length + 1, maxPoints, 'floats');
    if (br.bit() === 0) {
      out.push(toFloat(val)); // same value as before
      continue;
    }
    if (br.bit() === 1) {
      leading = br.num(5);
      let meaningful = br.num(6);
      if (meaningful === 0) meaningful = 64;
      trailing = 64 - leading - meaningful;
    }
    const meaningful = 64 - leading - trailing;
    const bits = br.big(meaningful);
    const next = val ^ (bits << BigInt(trailing));
    if (next === UVNAN) break;
    val = next;
    out.push(toFloat(val));
  }
  return out;
}
