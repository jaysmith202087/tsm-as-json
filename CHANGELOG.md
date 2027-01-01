# Changelog

## 0.1.0 (unreleased)

- Read InfluxDB TSM (tsm1) files: every block type and every encoding, with CRC32 checks.
- JSON output with exact int64/uint64 values and nanosecond timestamps; CLI with NDJSON streaming and filters.
- PostgreSQL loader (`tsm-as-json/postgres`, `--postgres`): `series` and `points` modes, JSONB, one transaction per file.
- Browser support: `File`/`Blob`/`ArrayBuffer` inputs with lazy reads, cross-realm typed arrays.
- Built with TypeScript 7. Dual ESM + CommonJS build; types verified for TypeScript 4.7–7.1 across node10, node16 and bundler resolution.
- Security hardening: bounds-checked index, point-count caps, Snappy bomb protection, prototype-pollution-safe tags, NUL-safe Postgres loading, fuzz suite. The CLI refuses connection strings with NUL characters (CVE-2026-142201 in `pg`), and table names can't contain them.
