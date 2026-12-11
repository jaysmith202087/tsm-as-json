import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { TSMReader, blobSource, tsmToJSON } from '../src/index.js';

const bytes = new Uint8Array(readFileSync(fileURLToPath(new URL('./fixtures/sample.tsm', import.meta.url))));

describe('input types used by browser and framework code', () => {
  it('accepts typed arrays and ArrayBuffers from another realm (jsdom, iframes, workers)', async () => {
    const foreign = runInNewContext('new Uint8Array(len)', { len: bytes.length }) as Uint8Array;
    foreign.set(bytes);
    expect(foreign instanceof Uint8Array).toBe(false); // the situation that breaks instanceof checks
    expect((await TSMReader.open(foreign)).keyCount).toBe(12);
    expect((await TSMReader.open(foreign.buffer as ArrayBuffer)).keyCount).toBe(12);
  });

  it('accepts Node Buffers, DataViews and plain ArrayBuffers', async () => {
    expect((await TSMReader.open(readFileSync(fileURLToPath(new URL('./fixtures/sample.tsm', import.meta.url))))).keyCount).toBe(12);
    expect((await TSMReader.open(new DataView(bytes.buffer.slice(0)) as unknown as Uint8Array)).keyCount).toBe(12);
    expect((await TSMReader.open(bytes.buffer.slice(0))).keyCount).toBe(12);
  });

  it('reads a Blob/File lazily, only fetching the slices it needs', async () => {
    const blob = new Blob([bytes]);
    const slices: Array<[number, number]> = [];
    const spy = { size: blob.size, slice: (a?: number, b?: number) => (slices.push([a!, b!]), blob.slice(a, b)) };
    const doc = await tsmToJSON(spy, { measurements: ['single'] });
    expect(doc.pointCount).toBe(1);
    const bytesRead = slices.reduce((n, [a, b]) => n + (b - a), 0);
    expect(bytesRead).toBeLessThan(bytes.length / 2); // header + index + one block, not the whole file
    expect((await TSMReader.open(blobSource(blob))).keyCount).toBe(12);
  });
});
