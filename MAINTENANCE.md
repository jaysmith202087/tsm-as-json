# Maintenance

Daily security & compatibility runs (Dec 11, 2026 – Jan 10, 2027). Each entry: what was checked, versions seen, advisories, changes, open items.

## Log

### 2026-12-11 (day 1)
- `npm audit`: 0 vulnerabilities at root, compat/react, compat/vue, compat/angular. Zero runtime deps; `pg` still an optional peer.
- Latest seen: TypeScript 7.0.2, React 19.3.1, Vue 3.5.47 (vue-tsc 3.4.1), Angular 22.3.3 (CLI 22.3.1), Vite 8.4.2, vitest 5.1.2, pg 8.23.1. No new major/minor: compat apps and TS_VERSIONS unchanged.
- Actions pins already at latest: checkout v7.0.1, setup-node v7.2.0, codeql-action v4.39.6. Dependabot PRs #1–#3 closed; nothing to apply.
- Node.js Dec 9 security release (22.24.0 / 24.24.0 / 26.15.0): HTTP/2, TLS, PEM issues; nothing the package calls directly. CI pins majors only, so it picks the patched versions up. Users connecting `pg` over TLS should upgrade Node.
- Gate: typecheck, 41 tests (Postgres included), build, publint/attw, smoke, compat 24/24 (headless Chrome): all passed.
- Open: Node 26 is the newest LTS line but isn't in the CI test matrix (`node: [22, 24]`). Couldn't verify it locally this run, so not added yet.

### 2026-12-12 (day 2)
- `npm audit`: 0 vulnerabilities at root, compat/react, compat/vue, compat/angular. Zero runtime deps; `pg` still an optional peer.
- Latest seen: unchanged from day 1 (TypeScript 7.0.2, React 19.3.1, Vue 3.5.47, Angular 22.3.3, Vite 8.4.2, vitest 5.1.2, pg 8.23.1). No new major/minor: compat apps and TS_VERSIONS unchanged.
- Bumped dev deps within semver: tsx 4.23.15 → 4.23.16, @arethetypeswrong/cli 0.18.5 → 0.18.6.
- Actions pins still latest (checkout v7.0.1, setup-node v7.2.0, codeql-action v4.39.6). No new advisories found for the watched packages; no new Node.js security release since Dec 9. Only PR refs #1–#3 (closed). No source code changed since last run.
- Gate: typecheck, 41 tests (Postgres included), build, publint/attw, smoke, compat 24/24 (headless Chrome): all passed.
- Open: Node 26 still not in the CI matrix; downloading a Node 26 binary to verify it locally was blocked in this environment, so it stays open.

### 2026-12-13 (day 3)
- `npm audit`: 0 vulnerabilities at root, compat/react, compat/vue, compat/angular. Zero runtime deps; `pg` still an optional peer. `npm outdated`: only @types/node (held on 22 on purpose).
- Latest seen: unchanged (TypeScript 7.0.2, React 19.3.1, Vue 3.5.47 / vue-tsc 3.4.1, Angular 22.3.3 / CLI 22.3.1, Vite 8.4.2, vitest 5.1.2, pg 8.23.1, tsx 4.23.16, publint 0.3.25, attw 0.18.6). No new major/minor: compat apps and TS_VERSIONS unchanged.
- Actions pins still latest (checkout v7.0.1, setup-node v7.2.0, codeql-action v4.39.6). No new advisories for the watched packages; no Node.js security release since Dec 9. Only PR refs #1–#3 (closed). No source code changed since last run.
- Gate: typecheck, 41 tests (Postgres included), build, publint/attw, smoke, compat 24/24 (headless Chrome): all passed. No dependency changes today.
- Open: Node 26 still not in the CI matrix (can't fetch a Node 26 binary here to verify locally).

### 2026-12-14 (day 4)
- `npm audit`: 0 vulnerabilities at root, compat/react, compat/vue, compat/angular. Zero runtime deps; `pg` still an optional peer. `npm outdated`: only @types/node (held on 22 on purpose).
- Latest seen: TypeScript 7.0.2, React 19.3.1, Vue 3.5.47 / vue-tsc 3.4.1, Angular 22.3.3 / CLI 22.3.1, Vite 8.4.3 (new patch), vitest 5.1.2, pg 8.23.1. No new major/minor: compat apps and TS_VERSIONS unchanged.
- Changed: vite 8.4.2 → 8.4.3 in lockfiles (root via vitest, compat/react, compat/vue; Angular's bundled vite left to @angular/build). codeql-action pin v4.39.6 → v4.39.7 (536ab0c, peeled tag SHA). checkout v7.0.1 and setup-node v7.2.0 still latest.
- No new advisories for the watched packages; no Node.js security release since Dec 9. Only PR refs #1–#3 (closed). No source code changed since last run.
- Gate: typecheck, 41 tests (Postgres included), build, publint/attw, smoke, compat 24/24 (headless Chrome): all passed.
- Open: Node 26 still not in the CI matrix (can't fetch a Node 26 binary here to verify locally).

### 2026-12-15 (day 5)
- `npm audit`: 0 vulnerabilities at root, compat/react, compat/vue, compat/angular. Zero runtime deps; `pg` still an optional peer. `npm outdated`: only @types/node (held on 22 on purpose).
- Latest seen: TypeScript 7.0.2, React 19.3.1, Vue 3.5.47 / vue-tsc 3.4.1, Angular 22.3.3 / CLI 22.3.1, Vite 8.4.4 (new patch), vitest 5.1.2, pg 8.23.1. No new major/minor: compat apps and TS_VERSIONS unchanged.
- Changed: vite 8.4.3 → 8.4.4 in lockfiles (root via vitest, compat/react, compat/vue); it pulls rolldown 1.4.0 → 1.5.0 and @oxc-project/types 0.161 → 0.162. Actions pins still latest (checkout v7.0.1, setup-node v7.2.0, codeql-action v4.39.7).
- Advisories: the actively exploited Vite dev-server CVE-2026-140097 (GHSA-p4f5-76q4-ffq7) only affects vite ≤8.3.6; we're on 8.4.x, so not affected. No other new advisories for watched packages; no Node.js security release since Dec 9. Only PR refs #1–#3 (closed). No source code changed since last run.
- Gate: typecheck, 41 tests (Postgres included), build, publint/attw, smoke, compat 24/24 (headless Chrome): all passed.
- Open: Node 26 still not in the CI matrix (can't fetch a Node 26 binary here to verify locally).

### 2026-12-18 (day 8)
- No log entries for Dec 16–17: those runs left no commits, so nothing was checked on those days. `npm audit`: 0 vulnerabilities at root, compat/react, compat/vue, compat/angular. Zero runtime deps; `pg` still an optional peer.
- Latest seen: **TypeScript 7.1.2 (new minor, released Dec 17)**, React 19.3.1, Vue 3.5.48 / vue-tsc 3.4.3, Angular 22.3.4 / CLI 22.3.2, Vite 8.4.4, vitest 5.1.2, pg 8.23.1.
- Changed: root typescript ^7.0.2 → ^7.1.2; compat/react typescript ~7.0.2 → ~7.1.2; added 7.1 to TS_VERSIONS (README/CHANGELOG updated, 4.7 still oldest). compat/vue: vue 3.5.48, vue-tsc 3.4.3. compat/angular: Angular 22.3.4 / CLI 22.3.2 (stays on TS 6.0: Angular's peer range is `>=6.0 <6.1`; Vue app also stays on 6.0).
- Applied Dependabot PR #4 on main (dev-only: prettier 3.10.3, @types/react 19.3.4, oxlint 1.98.0; lockfiles resolve only from registry.npmjs.org). PR #4 can be closed.
- Advisories: nothing new beyond the Dec 9 Node.js release and the Vite CVE-2026-140097 (both logged earlier, not affected). Malicious typosquat `@vitest-core/vitest` reported this week: not in any lockfile. Actions pins still latest (checkout v7.0.1, setup-node v7.2.0, codeql-action v4.39.7). No source code changed.
- Gate: typecheck, 41 tests (Postgres included), build, publint/attw, smoke, compat 27/27 (headless Chrome): all passed.
- Open: Node 26 still not in the CI matrix.

### 2026-12-19 (day 9)
- `npm audit`: 0 vulnerabilities at root, compat/react, compat/vue, compat/angular. Zero runtime deps; `pg` still an optional peer. Root `npm outdated`: only @types/node (held on 22 on purpose).
- Latest seen: unchanged from day 8 (TypeScript 7.1.2, React 19.3.1, Vue 3.5.48 / vue-tsc 3.4.3, Angular 22.3.4 / CLI 22.3.2, Vite 8.4.4, vitest 5.1.2, pg 8.23.1, tsx 4.23.16, publint 0.3.25, attw 0.18.6). No new major/minor: TS_VERSIONS unchanged.
- Changed: compat/vue @vitejs/plugin-vue 6.1.1 → 6.1.2 (dev-only, within semver). Actions pins still latest (checkout v7.0.1, setup-node v7.2.0, codeql-action v4.39.7).
- Advisories: nothing new beyond the Dec 9 Node.js release (logged earlier). PR refs #1–#4 only (#4 already applied on day 8; can be closed). No source code changed since last run.
- Gate: typecheck, 41 tests (Postgres included), build, publint/attw, smoke, compat 27/27 (headless Chrome): all passed.
- Open: Node 26 still not in the CI matrix.

### 2026-12-20 (day 10)
- `npm audit`: 0 vulnerabilities at root, compat/react, compat/vue, compat/angular. Zero runtime deps; `pg` still an optional peer. Root `npm outdated`: only @types/node (held on 22 on purpose).
- Latest seen: TypeScript 7.1.2, React 19.3.1, Vue 3.5.48 / vue-tsc 3.4.4 (new patch), Angular 22.3.4 / CLI 22.3.2, Vite 8.4.4, vitest 5.1.2, pg 8.23.1, tsx 4.23.16, publint 0.3.25, attw 0.18.6. No new major/minor: TS_VERSIONS unchanged.
- Changed: compat/vue vue-tsc 3.4.3 → 3.4.4 (dev-only, within semver). Actions pins still latest (checkout v7.0.1, setup-node v7.2.0, codeql-action v4.39.7).
- Advisories: Node.js CVE-2026-143945 (critical, JSON.parse memory corruption, Dec 17) affects only Node 26 ≤26.15.0 — fixed in 26.15.1. Not a package issue (CI/release use Node 18–24; 22/24 unaffected), but users on Node 26 must upgrade their runtime. Nothing new for the watched npm packages. PR refs #1–#4 only. No source code changed.
- Gate: typecheck, 41 tests (Postgres included), build, publint/attw, smoke, compat 27/27 (headless Chrome): all passed.
- Open: Node 26 still not in the CI matrix; when added, require ≥26.15.1.

### 2026-12-21 (day 11)
- `npm audit`: 0 vulnerabilities at root, compat/react, compat/vue, compat/angular. Zero runtime deps; `pg` still an optional peer. Root `npm outdated`: only @types/node (held on 22 on purpose).
- Latest seen: TypeScript 7.1.2, React 19.3.1, Vue 3.5.48 / vue-tsc 3.4.4, Angular 22.3.4 / CLI 22.3.2, Vite 8.4.5 (new patch), @vitejs/plugin-react 6.3.1, plugin-vue 6.1.2, vitest 5.1.2, pg 8.23.1, tsx 4.23.16, publint 0.3.25, attw 0.18.6. No new major/minor: TS_VERSIONS unchanged.
- Changed: vite 8.4.4 → 8.4.5 in lockfiles (root via vitest, compat/react, compat/vue); compat/react oxlint 1.98.0 → 1.99.0 (dev-only, within semver). Actions pins still latest (checkout v7.0.1, setup-node v7.2.0, codeql-action v4.39.7).
- Advisories: nothing new for the watched packages or Node.js beyond those already logged (Vite CVE-2026-140097, Node 26 CVE-2026-143945; not affected). PR refs #1–#4 only. No source code changed.
- Gate: typecheck, 41 tests (Postgres included), build, publint/attw, smoke, compat 27/27 (headless Chrome): all passed.
- Open: Node 26 still not in the CI matrix; when added, require ≥26.15.1.

### 2026-12-22 (day 12)
- `npm audit`: 0 vulnerabilities at root, compat/react, compat/vue, compat/angular. Zero runtime deps; `pg` still an optional peer. Root `npm outdated`: only @types/node (held on 22 on purpose).
- Latest seen: TypeScript 7.1.2, React 19.3.1, Vue 3.5.48 / vue-tsc 3.4.4, Angular 22.3.4 / CLI 22.3.2, Vite 8.4.5, **@vitejs/plugin-react 6.4.0 (new minor)**, plugin-vue 6.1.2, vitest 5.1.2, pg 8.23.1, tsx 4.23.16, publint 0.3.25, attw 0.18.6. No new TS/React/Vue/Angular/Vite major or minor: TS_VERSIONS unchanged.
- Changed: compat/react @vitejs/plugin-react 6.3.1 → 6.4.0 (dev-only, within semver). Actions pins still latest (checkout v7.0.1, setup-node v7.2.0, codeql-action v4.39.7).
- Advisories: nothing new for the watched packages or Node.js beyond those already logged (Dec 9 Node release, Vite CVE-2026-140097, Node 26 CVE-2026-143945; not affected). Recent @vitejs/plugin-rsc advisories don't apply (not used). PR refs #1–#4 only. No source code changed.
- Gate: typecheck, 41 tests (Postgres included), build, publint/attw, smoke, compat 27/27 (headless Chrome): all passed.
- Open: Node 26 still not in the CI matrix; when added, require ≥26.15.1.

### 2026-12-23 (day 13)
- `npm audit`: 0 vulnerabilities at root, compat/react, compat/vue, compat/angular. Zero runtime deps; `pg` still an optional peer. `npm outdated`: only @types/node (held on 22 on purpose) and TS 7.x in compat/vue + compat/angular (held on 6.0 on purpose: vue-tsc/Angular peer ranges).
- Latest seen: unchanged from day 12 (TypeScript 7.1.2, React 19.3.1, Vue 3.5.48 / vue-tsc 3.4.4, Angular 22.3.4 / CLI 22.3.2, Vite 8.4.5, plugin-react 6.4.0, plugin-vue 6.1.2, vitest 5.1.2, pg 8.23.1, tsx 4.23.16, publint 0.3.25, attw 0.18.6). TS_VERSIONS unchanged.
- Changed: nothing besides this log. Actions pins still latest (checkout v7.0.1, setup-node v7.2.0, codeql-action v4.39.7).
- Advisories: nothing new for the watched packages or Node.js beyond those already logged (Dec 9 Node release, Vite CVE-2026-140097, Node 26 CVE-2026-143945; not affected). PR refs #1–#4 only. No source code changed.
- Gate: typecheck, 41 tests (Postgres included), build, publint/attw, smoke, compat 27/27 (headless Chrome): all passed.
- Open: Node 26 still not in the CI matrix; when added, require ≥26.15.1.

### 2026-12-24 (day 14)
- `npm audit`: 0 vulnerabilities at root, compat/react, compat/vue, compat/angular. Zero runtime deps; `pg` still an optional peer. `npm outdated`: only @types/node (held on 22) and TS 7.x in compat/vue + compat/angular (held on 6.0: vue-tsc/Angular peer ranges).
- Latest seen: TypeScript 7.1.2, React 19.3.1, Vue 3.5.48 / vue-tsc 3.4.4, Angular 22.3.4 / CLI 22.3.2, **Vite 8.4.6 (new patch)**, plugin-react 6.4.0, plugin-vue 6.1.2, vitest 5.1.2, pg 8.23.1, tsx 4.23.16, publint 0.3.25, attw 0.18.6. No new major/minor: TS_VERSIONS unchanged.
- Changed: vite 8.4.5 → 8.4.6 (with rolldown 1.5.1 → 1.6.0) in lockfiles at root (via vitest), compat/react, compat/vue; dev-only, within semver. compat/angular keeps vite 8.3.8 (pinned by Angular's builder). Actions pins still latest (checkout v7.0.1, setup-node v7.2.0, codeql-action v4.39.7).
- Advisories: nothing new for the watched packages or Node.js beyond those already logged (Dec 9 Node release, Vite CVE-2026-140097, Node 26 CVE-2026-143945; not affected). PR refs #1–#4 only. No source code changed.
- Gate: typecheck, 41 tests (Postgres included), build, publint/attw, smoke, compat 27/27 (headless Chrome): all passed.
- Open: Node 26 still not in the CI matrix; when added, require ≥26.15.1.

### 2026-12-25 (day 15)
- `npm audit`: 0 vulnerabilities at root, compat/react, compat/vue, compat/angular. Zero runtime deps; `pg` still an optional peer. `npm outdated`: only @types/node (held on 22) and TS 7.x in compat/vue + compat/angular (held on 6.0: vue-tsc/Angular peer ranges).
- Latest seen: unchanged from day 14 (TypeScript 7.1.2, React 19.3.1, Vue 3.5.48 / vue-tsc 3.4.4, Angular 22.3.4 / CLI 22.3.2, Vite 8.4.6, plugin-react 6.4.0, plugin-vue 6.1.2, vitest 5.1.2, pg 8.23.1, tsx 4.23.16, publint 0.3.25, attw 0.18.6). TS_VERSIONS unchanged.
- Changed: nothing besides this log. Actions pins still latest (checkout v7.0.1, setup-node v7.2.0, codeql-action v4.39.7).
- Advisories: nothing new for the watched packages or Node.js beyond those already logged (Dec 9 Node release, Vite CVE-2026-140097, Node 26 CVE-2026-143945; not affected). PR refs #1–#4 only. No source code changed.
- Gate: typecheck, 41 tests (Postgres included), build, publint/attw, smoke, compat 27/27 (headless Chrome): all passed.
- Open: Node 26 still not in the CI matrix; when added, require ≥26.15.1.

### 2026-12-26 (day 16)
- `npm audit`: 0 vulnerabilities at root, compat/react, compat/vue, compat/angular. Zero runtime deps; `pg` still an optional peer. `npm outdated`: only @types/node (held on 22) and TS 7.x in compat/vue + compat/angular (held on 6.0: vue-tsc/Angular peer ranges).
- Latest seen: TypeScript 7.1.2, React 19.3.1, Vue 3.5.48 / **vue-tsc 3.4.5 (new patch)**, Angular 22.3.4 / CLI 22.3.2, Vite 8.4.6, plugin-react 6.4.0, plugin-vue 6.1.2, vitest 5.1.2, pg 8.23.1, tsx 4.23.16, publint 0.3.25, attw 0.18.6. No new major/minor: TS_VERSIONS unchanged.
- Changed: compat/vue vue-tsc 3.4.4 → 3.4.5 (dev-only, within semver). Actions pins still latest (checkout v7.0.1, setup-node v7.2.0, codeql-action v4.39.7).
- Advisories: nothing new for the watched packages or Node.js beyond those already logged (Dec 9 Node release, Vite CVE-2026-140097, Node 26 CVE-2026-143945; not affected). PR refs #1–#4 only. No source code changed.
- Gate: typecheck, 41 tests (Postgres included), build, publint/attw, smoke, compat 27/27 (headless Chrome): all passed.
- Open: Node 26 still not in the CI matrix; when added, require ≥26.15.1.

### 2026-12-27 (day 17)
- `npm audit`: 0 vulnerabilities at root, compat/react, compat/vue, compat/angular. Zero runtime deps; `pg` still an optional peer. `npm outdated`: only @types/node (held on 22) and TS 7.x in compat/vue + compat/angular (held on 6.0: vue-tsc/Angular peer ranges).
- Latest seen: unchanged from day 16 (TypeScript 7.1.2, React 19.3.1, Vue 3.5.48 / vue-tsc 3.4.5, Angular 22.3.4 / CLI 22.3.2, Vite 8.4.6, plugin-react 6.4.0, plugin-vue 6.1.2, vitest 5.1.2, pg 8.23.1, tsx 4.23.16, publint 0.3.25, attw 0.18.6). TS_VERSIONS unchanged.
- Changed: nothing besides this log. Actions pins still latest (checkout v7.0.1, setup-node v7.2.0, codeql-action v4.39.7).
- Advisories: web search found nothing new for the watched packages or Node.js beyond those already logged. No open PRs. CodeQL alerts not readable with this run's access (HTTP 403); the CodeQL and CI workflows succeeded on the previous commit. No source code changed.
- Gate: typecheck, 41 tests (Postgres included), build, publint/attw, smoke, compat 27/27 (headless Chrome): all passed.
- Open: Node 26 still not in the CI matrix; when added, require ≥26.15.1.

### 2026-12-28 (day 18)
- `npm audit`: 0 vulnerabilities at root, compat/react, compat/vue, compat/angular. Zero runtime deps; `pg` still an optional peer. `npm outdated`: only @types/node (held on 22) and TS 7.x in compat/vue + compat/angular (held on 6.0: vue-tsc/Angular peer ranges).
- Latest seen: unchanged from day 17 (TypeScript 7.1.2, React 19.3.1, Vue 3.5.48 / vue-tsc 3.4.5, Angular 22.3.4 / CLI 22.3.2, Vite 8.4.6, plugin-react 6.4.0, plugin-vue 6.1.2, vitest 5.1.2, pg 8.23.1, tsx 4.23.16, publint 0.3.25, attw 0.18.6). TS_VERSIONS unchanged.
- Changed: compat/react oxlint 1.99.0 → 1.100.0 (dev-only, within semver). Actions pins still latest (checkout v7.0.1, setup-node v7.2.0, codeql-action v4.39.7).
- Advisories: web search found nothing new that affects us. Vite CVE-2026-140098 (moderate) is listed for 8.4.0-beta.1 only; we use 8.4.6 (8.3.8 in Angular's builder). No open PRs. CodeQL alerts not readable with this run's access (HTTP 403); CI and CodeQL workflows succeeded on the previous commit. No source code changed.
- Gate: typecheck, 41 tests (Postgres included), build, publint/attw, smoke, compat 27/27 (headless Chrome): all passed.
- Open: Node 26 still not in the CI matrix; when added, require ≥26.15.1.

### 2026-12-29 (day 19)
- `npm audit`: 0 vulnerabilities at root, compat/react, compat/vue, compat/angular. Zero runtime deps; `pg` still an optional peer. `npm outdated`: @types/node (held on 22), TS 7.x in compat/vue + compat/angular (held on 6.0: vue-tsc/Angular peer ranges), and tsx (see below).
- Latest seen: unchanged from day 18 (TypeScript 7.1.2, React 19.3.1, Vue 3.5.48 / vue-tsc 3.4.5, Angular 22.3.4 / CLI 22.3.2, Vite 8.4.6, plugin-react 6.4.0, plugin-vue 6.1.2, vitest 5.1.2, pg 8.23.1, publint 0.3.25, attw 0.18.6), except **tsx 4.23.18 (new patch)**. TS_VERSIONS unchanged.
- Changed: nothing besides this log. tsx stays on 4.23.16: 4.23.17 and 4.23.18 were published only hours before this run and fix no known advisory, so the bump waits for the next run. Actions pins still latest (checkout v7.0.1, setup-node v7.2.0, codeql-action v4.39.7).
- Advisories: web search found nothing new that affects us. @angular/upgrade GHSA-xv7p-c2jx-4fj7 (moderate XSS, Dec 3) doesn't apply: not in any lockfile. No open PRs. CodeQL alerts not readable with this run's access (HTTP 403); CI and CodeQL workflows succeeded on the previous commit. No source code changed.
- Gate: typecheck, 41 tests (Postgres included), build, publint/attw, smoke, compat 27/27 (headless Chrome): all passed.
- Open: bump tsx to 4.23.18+ if it still looks clean. Node 26 still not in the CI matrix; when added, require ≥26.15.1.

### 2026-12-30 (day 20)
- `npm audit`: 0 vulnerabilities at root, compat/react, compat/vue, compat/angular. Zero runtime deps; `pg` still an optional peer. `npm outdated`: only @types/node (held on 22) and TS 7.x in compat/vue + compat/angular (held on 6.0: vue-tsc/Angular peer ranges).
- Latest seen: unchanged from day 19 (TypeScript 7.1.2, React 19.3.1, Vue 3.5.48 / vue-tsc 3.4.5, Angular 22.3.4 / CLI 22.3.2, Vite 8.4.6, plugin-react 6.4.0, plugin-vue 6.1.2, vitest 5.1.2, pg 8.23.1, tsx 4.23.18, publint 0.3.25, attw 0.18.6). TS_VERSIONS unchanged.
- Changed: tsx 4.23.16 → 4.23.18 in the root lockfile (dev-only, held on day 19). Compared the two tarballs: same dependencies, no install scripts, no new URLs or env access; npm provenance points to the tsx repo's release workflow. Release notes page couldn't be read (rate limit). Actions pins still latest (checkout v7.0.1, setup-node v7.2.0, codeql-action v4.39.7).
- Advisories: tsx CVE-2026-160213 (medium, published Dec 26: predictable temp cache dir, local attacker) affects ≤4.23.15 and was fixed in 4.23.16, which we've used since day 2; dev-only, never shipped to users. Web search found nothing else new. No open PRs. CodeQL alerts not readable with this run's access (HTTP 403); CI and CodeQL workflows succeeded on the previous commit. No source code changed.
- Gate: typecheck, 41 tests (Postgres included), build, publint/attw, smoke, compat 27/27 (headless Chrome): all passed.
- Open: Node 26 still not in the CI matrix; when added, require ≥26.15.1.

### 2026-12-31 (day 21)
- `npm audit`: 0 vulnerabilities at root, compat/react, compat/vue, compat/angular. Zero runtime deps; `pg` still an optional peer. `npm outdated`: only @types/node (held on 22) and TS 7.x in compat/vue + compat/angular (held on 6.0: vue-tsc/Angular peer ranges).
- Latest seen: unchanged from day 20 (TypeScript 7.1.2, React 19.3.1, Vue 3.5.48 / vue-tsc 3.4.5, Angular 22.3.4 / CLI 22.3.2, Vite 8.4.6, plugin-react 6.4.0, plugin-vue 6.1.2, vitest 5.1.2, pg 8.23.1, tsx 4.23.18, publint 0.3.25, attw 0.18.6). TS_VERSIONS unchanged. Actions pins still latest (checkout v7.0.1, setup-node v7.2.0, codeql-action v4.39.7).
- Advisory that affects us, missed by earlier runs: **CVE-2026-142201** / GHSA-rwhc-7ccg-62mq (medium, published Dec 2): NUL injection into the startup message, pg-protocol ≤1.16.1 and pg ≤8.23.1 (the latest). No fixed release; `npm audit` doesn't report it. Reproduced through a `--postgres`-style URL (`%00` set `search_path`).
- Changed: the CLI now rejects connection strings containing NUL/`%00`; `quoteIdent` rejects NUL in table names (before, it caused a protocol error, no injection seen). Tests added; SECURITY.md and CHANGELOG.md updated.
- Other advisories: vite-plus CVE-2026-162118/162119 (Dec 29) don't apply: not installed (only named as an optional peer of oxlint in compat/react). Web search found no Node.js security release after Dec 9. No open PRs. CodeQL alerts not readable (HTTP 403); CI and CodeQL workflows succeeded on the previous commit.
- Gate: typecheck, 42 tests (Postgres included), build, publint/attw, smoke, compat 27/27 (headless Chrome): all passed.
- Open: bump pg once a release fixes CVE-2026-142201; library users who build their own `pg` client from untrusted settings stay exposed until then. Node 26 still not in the CI matrix; when added, require ≥26.15.1.

### 2027-01-01 (day 22)
- `npm audit`: 0 vulnerabilities at root, compat/react, compat/vue, compat/angular. Zero runtime deps; `pg` still an optional peer. `npm outdated`: only @types/node (held on 22) and TS 7.x in compat/vue + compat/angular (held on 6.0: vue-tsc/Angular peer ranges).
- Latest seen: unchanged from day 21 (TypeScript 7.1.2, React 19.3.1, vue-tsc 3.4.5, Angular 22.3.4 / CLI 22.3.2, Vite 8.4.6, plugin-react 6.4.0, plugin-vue 6.1.2, vitest 5.1.2, pg 8.23.1, tsx 4.23.18, publint 0.3.25, attw 0.18.6), except **Vue 3.5.49 (new patch)**. TS_VERSIONS unchanged. Actions pins still latest (checkout v7.0.1, setup-node v7.2.0, codeql-action v4.39.7).
- Changed: compat/vue Vue 3.5.48 → 3.5.49 (lockfile only, test app only). Published about 23 h before this run; has npm provenance, no install scripts, and a pattern scan of the tarball diff found no new network, eval or child-process use. Changelog not read.
- CVE-2026-142201 (pg): still no fixed release (pg 8.23.1 / pg-protocol 1.16.1 are the latest). Fuzzed day 21's CLI guard against `pg-connection-string`: about 440k parsed URLs without `%00`, none decoded to a NUL.
- Other advisories: web search found nothing new that affects us and no Node.js security release after Dec 9 (GitHub's advisory API isn't reachable from these runs). No open PRs. CodeQL alerts not readable (HTTP 403); CI succeeded on the previous commit. No source code changed.
- Gate: typecheck, 42 tests (Postgres included), build, publint/attw, smoke, compat 27/27 (headless Chrome): all passed.
- Open: bump pg once a release fixes CVE-2026-142201. Node 26 still not in the CI matrix; when added, require ≥26.15.1.
