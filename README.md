# tsm-as-json

Read **InfluxDB TSM files** (`*.tsm`, the Time-Structured Merge tree storage format used by InfluxDB 1.x and 2.x) and get every series and point back as **JSON**. Use it as a library or from the command line.

- No runtime dependencies. It has its own decoders for Gorilla floats, simple8b, zigzag/RLE integers, bit-packed booleans and Snappy strings.
- Exact values: int64/uint64 values and nanosecond timestamps are decoded as `bigint`, and JSON output never silently loses precision.
- Handles large files: the reader loads only the index, decodes blocks on demand, and the CLI streams output (NDJSON or one JSON document).
- Verified against files written by InfluxDB's own `tsm1` writer (see [Testing](#testing)).
- Checks the CRC32 of every block by default.

## Install

```sh
npm install tsm-as-json
# or run the CLI without installing
npx tsm-as-json 000000001-000000001.tsm --pretty
```

Requires Node.js 18 or newer. The core (`tsm-as-json`) works on plain `Uint8Array`s, so it also runs in browsers, Deno and Bun. File helpers live in `tsm-as-json/node`.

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

Filters: `measurements`, `fields`, `keyPrefix`, `filter(info)`, `start`, `end`.
JSON options: `time` (`iso` \| `ns` \| `us` \| `ms` \| `s`), `integers` (`auto` \| `string` \| `number`), `layout` (`points` \| `columns`).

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

`test/fixtures/sample.tsm` was written by InfluxDB's own `tsm1` writer and encoders (v1.11.8). It covers every block type and every timestamp and integer encoding, plus edge cases: ±Inf, -0, int64/uint64 limits, pre-1970 times, multi-block keys, Unicode strings and escaped keys. The tests check that every decoded point matches what InfluxDB wrote. To regenerate the fixtures (needs Go):

```sh
./scripts/fixturegen/generate.sh
```

## License

MIT
