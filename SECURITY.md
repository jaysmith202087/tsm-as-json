# Security Policy

## Supported versions

Only the latest release line gets security fixes.

| Version | Supported |
|---------|-----------|
| 0.x (latest) | ✅ |

## Reporting a vulnerability

Please **do not open a public issue** for security problems. Report them privately through GitHub: **Security → Report a vulnerability** on this repository (private vulnerability reporting).

Include a description, the affected version, and if possible a TSM file or snippet that reproduces the problem. You should get a response within 7 days. Once a fix is released, the advisory will be published with credit, unless you prefer not to be named.

## Threat model

`tsm-as-json` is designed to read **untrusted** TSM files safely, for example files uploaded in a browser.

- **Decoders never trust sizes from the file.** Index entries must point inside the data section. Point counts are capped (`maxPointsPerBlock`, default 1,000,000). Snappy output size is checked against the maximum possible expansion before anything is allocated. Malformed input throws `TSMFormatError`.
- **No prototype pollution.** Tag names such as `__proto__` or `constructor` become ordinary own properties.
- **Integrity:** the CRC32 of every block is checked by default (`verifyChecksums: false` turns this off).
- **PostgreSQL loader:** every value is sent as a bound parameter, never spliced into SQL. Table names are quoted as identifiers. NUL characters, which Postgres can't store in `text`/`jsonb`, are replaced with U+FFFD. The CLI rejects connection strings containing NUL (`%00`), because `pg` up to at least 8.23.1 lets them inject server parameters (CVE-2026-142201). If you create the `pg` client yourself, don't build its connection settings from untrusted input.
- **Supply chain:** zero runtime dependencies (`pg` is an optional peer dependency). Releases are published from GitHub Actions with npm provenance. CI actions are pinned to commit SHAs, and Dependabot and CodeQL run continuously.

A fuzz suite (`test/security.test.ts`) feeds thousands of mutated files and random byte strings through every decoder on every CI run.

Out of scope: denial of service from legitimately huge files (decoding a 10 GB file takes time and memory proportional to its size), and anything an attacker can do with the database credentials you pass to the loader.
