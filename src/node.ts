import { open } from 'node:fs/promises';
import { tsmToJSON, type JSONDocument, type TSMToJSONOptions } from './json.js';
import { TSMReader, type ByteSource } from './reader.js';

/** A {@link ByteSource} that reads a file on demand instead of loading it whole. */
export async function fileSource(path: string): Promise<ByteSource> {
  const handle = await open(path, 'r');
  const { size } = await handle.stat();
  return {
    size,
    async read(offset, length) {
      const buf = new Uint8Array(length);
      let done = 0;
      while (done < length) {
        const { bytesRead } = await handle.read(buf, done, length - done, offset + done);
        if (bytesRead === 0) throw new Error(`unexpected end of file reading ${path}`);
        done += bytesRead;
      }
      return buf;
    },
    async close() {
      await handle.close();
    },
  };
}

/** Opens a `.tsm` file from disk. Call `reader.close()` when finished. */
export async function openTSMFile(path: string): Promise<TSMReader> {
  const source = await fileSource(path);
  try {
    return await TSMReader.open(source);
  } catch (err) {
    await source.close?.();
    throw err;
  }
}

/** Reads a `.tsm` file from disk straight into a JSON-safe document. */
export async function readTSMFile(path: string, options: TSMToJSONOptions = {}): Promise<JSONDocument> {
  const reader = await openTSMFile(path);
  try {
    return await tsmToJSON(reader, options);
  } finally {
    await reader.close();
  }
}

export * from './index.js';
