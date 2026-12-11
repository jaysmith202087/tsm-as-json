// Type-checks (and runs) every public entry point the way a plain TypeScript project would.
import { TSMReader, tsmToJSON, blobSource, parseKey, type JSONDocument, type SeriesData, type FieldValue } from 'tsm-as-json';
import { readTSMFile, openTSMFile } from 'tsm-as-json/node';
import { loadTSMIntoPostgres, createTableSQL, type Queryable, type LoadOptions } from 'tsm-as-json/postgres';

// No DOM or Node types are loaded on purpose: the package types must not need either.
declare const process: { argv: string[]; exitCode?: number };
declare const console: { log(...a: unknown[]): void; error(...a: unknown[]): void };

async function main(file: string): Promise<void> {
  const doc: JSONDocument = await readTSMFile(file, { time: 'ns', measurements: ['net'] });
  const reader: TSMReader = await openTSMFile(file);
  const s: SeriesData = await reader.readSeries('net,iface=eth0#!~#bytes_recv');
  const last: FieldValue = s.values[s.values.length - 1];
  await reader.close();
  const sql: string[] = createTableSQL('points', 'x.y');
  const opts: LoadOptions = { mode: 'series', chunkSize: 10 };
  const fakeDb: Queryable = { query: async () => ({}) };
  void loadTSMIntoPostgres; void fakeDb; void opts; void blobSource; void tsmToJSON;
  const tags: Record<string, string> = parseKey('m,a=b#!~#f').tags;
  console.log(`ok series=${doc.seriesCount} last=${String(last)} sql=${sql.length} tag=${tags.a}`);
}

main(process.argv[2]).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
