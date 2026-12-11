import { DEFAULT_MAX_POINTS_PER_BLOCK, readUvarint, TSMFormatError } from './encoding/bytes.js';
import { decodeBooleans } from './encoding/boolean.js';
import { decodeFloats } from './encoding/float.js';
import { decodeIntegers, decodeUnsigned } from './encoding/integer.js';
import { decodeStrings } from './encoding/string.js';
import { decodeTimestamps } from './encoding/timestamp.js';

export type FieldType = 'float' | 'integer' | 'boolean' | 'string' | 'unsigned';

/** Block type byte -> field type, as defined in tsm1/encoding.go. */
export const BLOCK_TYPES: Readonly<Record<number, FieldType>> = {
  0: 'float',
  1: 'integer',
  2: 'boolean',
  3: 'string',
  4: 'unsigned',
};

export type FieldValue = number | bigint | boolean | string;

export interface DecodedBlock {
  type: FieldType;
  /** Nanosecond Unix timestamps. */
  times: bigint[];
  values: FieldValue[];
}

export function blockTypeName(typ: number): FieldType {
  const name = BLOCK_TYPES[typ];
  if (!name) throw new TSMFormatError(`unknown block type ${typ}`);
  return name;
}

/**
 * Decodes one TSM data block (without its 4-byte CRC prefix):
 * `type(1) | uvarint(len(ts)) | ts block | values block`.
 */
export interface DecodeOptions {
  /** Refuse blocks claiming more points than this (default 1,000,000). Protects against crafted files. */
  maxPointsPerBlock?: number;
}

export function decodeBlock(block: Uint8Array, options: DecodeOptions = {}): DecodedBlock {
  const max = options.maxPointsPerBlock ?? DEFAULT_MAX_POINTS_PER_BLOCK;
  if (block.length < 1) throw new TSMFormatError('empty block');
  const type = blockTypeName(block[0]);
  const [tsLen, tsStart] = readUvarint(block, 1);
  const tsEnd = tsStart + tsLen;
  if (tsEnd > block.length) throw new TSMFormatError('block: not enough data for timestamps');

  const times = decodeTimestamps(block.subarray(tsStart, tsEnd), max);
  const vb = block.subarray(tsEnd);
  let values: FieldValue[];
  switch (type) {
    case 'float':
      values = decodeFloats(vb, max);
      break;
    case 'integer':
      values = decodeIntegers(vb, max);
      break;
    case 'unsigned':
      values = decodeUnsigned(vb, max);
      break;
    case 'boolean':
      values = decodeBooleans(vb, max);
      break;
    case 'string':
      values = decodeStrings(vb, max);
      break;
  }
  if (values.length !== times.length) {
    throw new TSMFormatError(
      `block has ${times.length} timestamps but ${values.length} values`,
    );
  }
  return { type, times, values };
}
