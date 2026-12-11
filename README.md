# tsm-as-json

Read **InfluxDB TSM files** (`*.tsm`, the Time-Structured Merge tree storage format used by InfluxDB 1.x and 2.x) and get every series and point back as **JSON**, or **load them into PostgreSQL as JSONB**. Use it as a library or from the command line.

- No runtime dependencies. It has its own decoders for Gorilla floats, simple8b, zigzag/RLE integers, bit-packed booleans and Snappy strings.
- Exact values: int64/uint64 values and nanosecond timestamps are decoded as `bigint`, and JSON output never silently loses precision.
- Handles large files: the reader loads only the index, decodes blocks on demand, and the CLI streams output (NDJSON or one JSON document).
- Verified against files written by InfluxDB's own `tsm1` writer (see [Testing](#testing)).
- Checks the CRC32 of every block by default.
- Postgres loader: loads files into JSONB tables in one transaction, keeps int64 values exact, and makes tags queryable with `@>`.

## Install

```sh
npm install tsm-as-json
# or run the CLI without installing
npx tsm-as-json 000000001-000000001.tsm --pretty
```

Requires Node.js 18 or newer. For the Postgres loader, also `npm install pg`. The core (`tsm-as-json`) works on plain `Uint8Array`s, so it also runs in browsers, Deno and Bun. File helpers live in `tsm-as-json/node`.

## CLI

```text
tsm-as-json <file.tsm | shard-dir>... [options]

Output:
  -o, --output <file>       Write to a file instead of stdout
  -p, --pretty              Pretty-print (ignored with --ndjson)
      --ndjson              One JSON object per series per line (streams; best for big files)
      --keys                Only list keys with type, point count and time range
      --time <fmt>          iso (default) | ns | us | ms | s
      --integers <fmt>      auto (default) | string | number
      --layout <layout>     points (default) | columns

Filters:
  -m, --measurement <name>  Only this measurement (repeatable)
  -f, --field <name>        Only this field (repeatable)
  -k, --key <prefix>        Only keys starting with this prefix
      --start <time>        Inclusive start (RFC 3339 or integer nanoseconds)
      --end <time>          Inclusive end   (RFC 3339 or integer nanoseconds)

Load into PostgreSQL (needs the "pg" package installed):
      --postgres <url>      Connection string (or "env" to use DATABASE_URL)
      --table <name>        Target table (default tsm_series / tsm_points)
      --mode <mode>         series (default) | points
      --replace             Delete rows previously loaded from the same file first
      --chunk-size <n>      Series mode: max points per row (default 10000)

Other:
      --no-verify           Skip CRC32 checks on blocks
```

Examples:

```sh
# Whole file, pretty-printed
tsm-as-json 000000001-000000001.tsm --pretty

# Every .tsm file in a shard directory, one series per line, cpu only
tsm-as-json /var/lib/influxdb/data/telegraf/autogen/1 --ndjson -m cpu > cpu.ndjson

# What's in this file?
tsm-as-json data.tsm --keys --pretty

# One hour of one field, timestamps as exact nanosecond strings
tsm-as-json data.tsm -m cpu -f usage_user --start 2025-12-11T00:00:00Z --end 2025-12-11T01:00:00Z --time ns
```

### Output shape

```json
{
  "file": "000000001-000000001.tsm",
  "format": "tsm",
  "version": 1,
  "series": [
    {
      "key": "cpu,host=server01,region=us-east#!~#usage_user",
      "measurement": "cpu",
      "tags": { "host": "server01", "region": "us-east" },
      "field": "usage_user",
      "type": "float",
      "count": 2,
      "points": [
        { "time": "2025-12-11T00:00:00Z", "value": 20 },
        { "time": "2025-12-11T00:00:10Z", "value": 20.49916708323414 }
      ]
    }
  ],
  "seriesCount": 1,
  "pointCount": 2
}
```

With `--layout columns`, each series has `times: [...]` and `values: [...]` arrays in place of `points`.

How values are written as JSON:

| TSM type   | JSON                                                                               |
|------------|------------------------------------------------------------------------------------|
| `float`    | number; `Infinity`, `-Infinity` and `NaN` become strings                           |
| `integer`  | number when it's a safe integer, otherwise a string (`--integers` changes this)    |
| `unsigned` | same as `integer`                                                                  |
| `boolean`  | `true` / `false`                                                                   |
| `string`   | string                                                                             |

`iso` timestamps keep full nanosecond precision (`2025-12-11T00:00:00.123456789Z`) and work for times before 1970.

## Library

```ts
import { readTSMFile, openTSMFile } from 'tsm-as-json/node';

// Everything at once
const doc = await readTSMFile('000000001-000000001.tsm', { time: 'iso', measurements: ['cpu'] });
console.log(doc.series[0].points);

// Or stream series by series, with raw bigint timestamps and values
const reader = await openTSMFile('000000001-000000001.tsm');
try {
  for (const key of reader.keys()) console.log(key, reader.info(key)!.type);

  for await (const s of reader.series({ start: '2025-12-11T00:00:00Z' })) {
    // s.times: bigint[] (ns), s.values: number[] | bigint[] | boolean[] | string[]
    console.log(s.measurement, s.tags, s.field, s.times.length);
  }
} finally {
  await reader.close();
}
```

From bytes (browser, Deno, Bun, or already in memory):

```ts
import { TSMReader, tsmToJSON } from 'tsm-as-json';

const bytes = new Uint8Array(await (await fetch('/data.tsm')).arrayBuffer());
const json = await tsmToJSON(bytes, { time: 'ms', layout: 'columns' });
```

### API

| Export | What it does |
|---|---|
| `TSMReader.open(bytes \| ByteSource)` | Reads the header, footer and index |
| `reader.keys()` / `reader.keyInfos()` / `reader.info(key)` | Keys, plus type, parsed tags and block index entries |
| `reader.readSeries(key, { start, end, verifyChecksums })` | Decodes one key into `{ times: bigint[], values }` |
| `reader.series(filters)` | Async iterator over decoded series |
| `reader.timeRange()` | Min/max time across the file (from the index) |
| `tsmToJSON(input, options)` / `tsmToJSONString(...)` | Whole file to a JSON-safe object / string |
| `seriesToJSON(series, options)` | One decoded series to JSON |
| `parseKey(key)` | `cpu,host=a#!~#usage` to `{ measurement, tags, field }` |
| `decodeBlock(block)` | Decodes a single raw TSM block |
| `readTSMFile`, `openTSMFile`, `fileSource` (`tsm-as-json/node`) | File-backed helpers that read on demand |
| `loadTSMIntoPostgres`, `loadTSMFilesIntoPostgres`, `createTableSQL` (`tsm-as-json/postgres`) | Load into PostgreSQL ([details](#load-into-postgresql)) |

Filters: `measurements`, `fields`, `keyPrefix`, `filter(info)`, `start`, `end`.
JSON options: `time` (`iso` \| `ns` \| `us` \| `ms` \| `s`), `integers` (`auto` \| `string` \| `number`), `layout` (`points` \| `columns`).

## Load into PostgreSQL

Install the `pg` driver alongside the package (it's an optional peer dependency):

```sh
npm install tsm-as-json pg
```

### From the CLI

```sh
# One row per series, points as a JSONB array (default "series" mode)
tsm-as-json 000000001-000000001.tsm --postgres postgres://user:pass@localhost:5432/metrics

# One row per point, a whole shard directory, into a custom table
tsm-as-json /var/lib/influxdb/data/telegraf/autogen/1 \
  --postgres env --mode points --table influx.cpu_points -m cpu   # "env" reads DATABASE_URL

# Re-running the same file? --replace deletes that file's earlier rows first
tsm-as-json data.tsm --postgres env --replace
```

Each file loads in its own transaction, so a corrupt block or lost connection leaves no partial data behind.

### From code

```ts
import pg from 'pg';
import { loadTSMIntoPostgres } from 'tsm-as-json/postgres';

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const result = await loadTSMIntoPostgres(pool, '000000001-000000001.tsm', {
  mode: 'points',          // or 'series' (default)
  table: 'tsm_points',     // schema-qualified names work too
  measurements: ['cpu'],   // any reader filter: fields, keyPrefix, start, end, ...
  replaceFile: true,
});
console.log(result); // { table, mode, series, points, rows }
```

`loadTSMIntoPostgres(db, input, options)` takes any client with `query(text, values)`: a `pg` Client or Pool, or PGlite. `input` can be a file path, bytes, a `ByteSource` or an open `TSMReader`. `loadTSMFilesIntoPostgres(db, paths, options)` loads several files. `createTableSQL(mode, table)` returns the DDL if you'd rather create tables yourself (then pass `createTable: false`).

| Option | Default | |
|---|---|---|
| `mode` | `series` | `series`: one row per series chunk with a JSONB `points` array. `points`: one row per point |
| `table` | `tsm_series` / `tsm_points` | Target table; it (and its schema) is created if missing (`createTable: false` to skip) |
| `chunkSize` | `10000` | Series mode: max points per row |
| `time` | `iso` | Time format inside series-mode JSONB (`iso`, `ns`, `us`, `ms`, `s`) |
| `replaceFile` | `false` | Delete rows with the same `file` label first |
| `fileLabel` | the path | Value stored in the `file` column |
| `batchSize` | 1000 / 5000 | Rows per `INSERT` |
| `transaction` | `true` | Wrap the load in `BEGIN`/`COMMIT` |

### Tables

**`points` mode** (`tsm_points`): `file, key, measurement, tags jsonb, field, type, time timestamptz, time_ns bigint, value jsonb, loaded_at`. Indexed on `(measurement, field, time_ns)`, `file`, and GIN on `tags`.

**`series` mode** (`tsm_series`): `file, key, measurement, tags jsonb, field, type, chunk, point_count, min_time, max_time, min_time_ns, max_time_ns, points jsonb, loaded_at`. `points` holds `[{"time": ..., "value": ...}, ...]`.

`time_ns` keeps full nanosecond precision; `timestamptz` is rounded to microseconds. Values are stored as JSONB numbers, which Postgres keeps as exact `numeric`, so int64/uint64 values such as `9223372036854775807` load with no rounding. Float `±Infinity` is stored as the strings `"Infinity"` / `"-Infinity"`.

### Querying

```sql
-- Average CPU per host for one hour (points mode)
SELECT tags->>'host' AS host, avg((value)::float8) AS avg_usage
FROM tsm_points
WHERE measurement = 'cpu' AND field = 'usage_user'
  AND time BETWEEN '2025-12-11 00:00Z' AND '2025-12-11 01:00Z'
GROUP BY 1;

-- Filter by tag with the GIN index
SELECT time, value FROM tsm_points WHERE tags @> '{"region": "us-east"}' ORDER BY time_ns;

-- Unpack series-mode rows into points
SELECT s.measurement, s.tags, p->>'time' AS time, p->'value' AS value
FROM tsm_series s, jsonb_array_elements(s.points) AS p
WHERE s.measurement = 'disk';
```

## Notes and limitations

- **Tombstones are not applied.** InfluxDB records deletes in `.tombstone` files next to the `.tsm` file. Points deleted that way, but not yet compacted away, will still show up.
- Only reads TSM files themselves. It does not read the WAL (`.wal`) or the series index (`_series`, `index/`). Data still in the WAL is not in any `.tsm` file yet.
- When a key has overlapping blocks, points are returned in time order and the last-written value wins for duplicate timestamps (the same rule InfluxDB uses).
- InfluxDB 3.x stores data as Parquet, not TSM.

## File format (quick reference)

```
┌────────┬─────────────────────────┬──────────────────────┬────────────────┐
│ Header │ Blocks                  │ Index                │ Footer         │
│ 5 B    │ [CRC32 4B | block] ...  │ per key, sorted      │ index offset 8B│
└────────┴─────────────────────────┴──────────────────────┴────────────────┘
Header: magic 0x16D116D1 (4B) + version 1 (1B)
Block:  type (1B) | uvarint len(ts) | timestamps | values
Index:  keyLen u16 | key | type u8 | count u16 | count × (minTime i64, maxTime i64, offset u64, size u32)
```

All integers are big-endian. Timestamps use delta + simple8b, RLE or raw encoding. Values use Gorilla XOR (float), zigzag delta + simple8b/RLE/raw (integer, unsigned), bit packing (boolean) or Snappy (string).

## Testing

```sh
npm test
```

`test/fixtures/sample.tsm` was written by InfluxDB's own `tsm1` writer and encoders (v1.11.8). It covers every block type and every timestamp and integer encoding, plus edge cases: ±Inf, -0, int64/uint64 limits, pre-1970 times, multi-block keys, Unicode strings and escaped keys. The tests check that every decoded point matches what InfluxDB wrote. The Postgres tests load that file into a real server in both modes and check every stored value. They use `TSM_TEST_PG_URL` (default `postgres://postgres:postgres@localhost:5432/tsm_test`) and are skipped if no server is reachable. To regenerate the fixtures (needs Go):

```sh
./scripts/fixturegen/generate.sh
```

## License

MIT
