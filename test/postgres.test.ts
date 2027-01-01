import { readFileSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTableSQL, loadTSMIntoPostgres, quoteIdent } from '../src/postgres.js';

const url = process.env.TSM_TEST_PG_URL ?? 'postgres://postgres:postgres@localhost:5432/tsm_test';
const fixture = (name: string) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));
const sample = fixture('sample.tsm');
const expected: { series: Array<{ key: string; type: string; points: Array<{ time: string; value: unknown }> }> } =
  JSON.parse(readFileSync(fixture('sample.expected.json'), 'utf8'));
const totalPoints = expected.series.reduce((n, s) => n + s.points.length, 0);

// Expected value as Postgres renders it with `->>` (jsonb numbers are numeric, so exact).
function pgText(type: string, v: unknown): string {
  if (type === 'float') {
    if (v === '-0') return '0';
    if (typeof v === 'string') return v; // Infinity / -Infinity stored as strings
  }
  return String(v);
}

// Postgres prints numeric in plain decimal (1e-300 -> 0.000…1), so compare floats by value.
const norm = (type: string, text: string) =>
  type === 'float' && text !== 'Infinity' && text !== '-Infinity' ? String(Number(text)) : text;

let pool: pg.Pool | undefined;
let available = false;

beforeAll(async () => {
  pool = new pg.Pool({ connectionString: url, max: 3 });
  try {
    await pool.query('SELECT 1');
    available = true;
    await pool.query('DROP SCHEMA IF EXISTS tsm_test, tsm_cli_schema CASCADE');
    await pool.query('CREATE SCHEMA tsm_test');
  } catch {
    console.warn(`Postgres not reachable at ${url}; skipping Postgres tests`);
  }
});

afterAll(async () => {
  if (available) await pool!.query('DROP SCHEMA IF EXISTS tsm_test, tsm_cli_schema CASCADE');
  await pool?.end();
});

describe('Postgres loader', () => {
  it('quotes identifiers', () => {
    expect(quoteIdent('a.b')).toBe('"a"."b"');
    expect(quoteIdent('we"ird')).toBe('"we""ird"');
    expect(() => quoteIdent('a\u0000b')).toThrow(/NUL/);
    expect(createTableSQL('points', 'x.y')[0]).toBe('CREATE SCHEMA IF NOT EXISTS "x"');
    expect(createTableSQL('points', 'x.y')[1]).toContain('CREATE TABLE IF NOT EXISTS "x"."y"');
  });

  it('loads every point exactly in points mode', async (ctx) => {
    if (!available) return ctx.skip();
    const r = await loadTSMIntoPostgres(pool!, sample, { mode: 'points', table: 'tsm_test.points', batchSize: 777 });
    expect(r).toMatchObject({ series: expected.series.length, points: totalPoints, rows: totalPoints });

    const { rows } = await pool!.query(
      `SELECT key, type, time_ns::text AS t, value #>> '{}' AS v FROM tsm_test.points ORDER BY key, time_ns, id`,
    );
    expect(rows).toHaveLength(totalPoints);
    const byKey = new Map<string, Array<{ t: string; v: string }>>();
    for (const row of rows) {
      if (!byKey.has(row.key)) byKey.set(row.key, []);
      byKey.get(row.key)!.push({ t: row.t, v: row.v });
    }
    for (const s of expected.series) {
      const got = byKey.get(s.key)!;
      expect(got.map((g) => g.t)).toEqual(s.points.map((p) => p.time));
      expect(got.map((g) => norm(s.type, g.v))).toEqual(s.points.map((p) => norm(s.type, pgText(s.type, p.value))));
    }

    // jsonb keeps int64 limits exactly and supports numeric comparisons
    const huge = await pool!.query(
      `SELECT value::text AS v FROM tsm_test.points WHERE field = 'huge_uncompressed' AND (value)::numeric > 9007199254740992 ORDER BY time_ns`,
    );
    expect(huge.rows.map((x) => x.v)).toEqual(['9223372036854775807', '9007199254740993']);

    // tags are queryable with jsonb containment
    const tagged = await pool!.query(
      `SELECT count(*)::int AS n FROM tsm_test.points WHERE tags @> '{"city":"New York"}'`,
    );
    expect(tagged.rows[0].n).toBe(2);

    // timestamptz column is filled (microsecond precision)
    const t = await pool!.query(`SELECT to_char(min(time) AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS d FROM tsm_test.points WHERE measurement = 'history'`);
    expect(t.rows[0].d).toBe('1754-08-30');
  });

  it('loads series mode with chunking and exact JSONB arrays', async (ctx) => {
    if (!available) return ctx.skip();
    const r = await loadTSMIntoPostgres(pool!, sample, { table: 'tsm_test.series', chunkSize: 400, time: 'ns' });
    expect(r.series).toBe(expected.series.length);

    const disk = await pool!.query(
      `SELECT chunk, point_count, min_time_ns::text AS lo, max_time_ns::text AS hi FROM tsm_test.series
       WHERE measurement = 'disk' ORDER BY chunk`,
    );
    expect(disk.rows.map((x) => x.point_count)).toEqual([400, 400, 400, 400, 400, 400, 400, 200]);

    const pts = await pool!.query(
      `SELECT s.key, p->>'time' AS t, p->>'value' AS v
       FROM tsm_test.series s, jsonb_array_elements(s.points) WITH ORDINALITY AS e(p, n)
       ORDER BY s.key, s.chunk, e.n`,
    );
    expect(pts.rows).toHaveLength(totalPoints);
    const got = new Map<string, string[]>();
    const types = new Map(expected.series.map((s) => [s.key, s.type]));
    for (const row of pts.rows) {
      if (!got.has(row.key)) got.set(row.key, []);
      got.get(row.key)!.push(`${row.t}=${norm(types.get(row.key)!, row.v)}`);
    }
    for (const s of expected.series) {
      expect(got.get(s.key)).toEqual(s.points.map((p) => `${p.time}=${norm(s.type, pgText(s.type, p.value))}`));
    }
  });

  it('replaces rows from the same file and rolls back on error', async (ctx) => {
    if (!available) return ctx.skip();
    const opts = { mode: 'points' as const, table: 'tsm_test.replace', measurements: ['net'] };
    await loadTSMIntoPostgres(pool!, sample, opts);
    await loadTSMIntoPostgres(pool!, sample, { ...opts, replaceFile: true });
    const n = await pool!.query('SELECT count(*)::int AS n FROM tsm_test.replace');
    expect(n.rows[0].n).toBe(51);

    const bad = new Uint8Array(readFileSync(sample));
    bad[100] ^= 0xff; // corrupt a block: the CRC check fails mid-load
    await expect(loadTSMIntoPostgres(pool!, bad, { mode: 'points', table: 'tsm_test.rollback' })).rejects.toThrow(/checksum/);
    const exists = await pool!.query(`SELECT to_regclass('tsm_test.rollback') AS t`);
    expect(exists.rows[0].t).toBeNull(); // CREATE TABLE was rolled back too
  });

  it('stores NUL bytes and __proto__ tags safely', async (ctx) => {
    if (!available) return ctx.skip();
    await loadTSMIntoPostgres(pool!, fixture('hostile.tsm'), { mode: 'points', table: 'tsm_test.hostile' });
    const r = await pool!.query(`SELECT tags->>'__proto__' AS p, value #>> '{}' AS v FROM tsm_test.hostile ORDER BY time_ns`);
    expect(r.rows).toEqual([
      { p: 'polluted', v: 'nul\uFFFDinside' },
      { p: 'polluted', v: '\uFFFD' },
    ]);
  });

  // Needs no server: the CLI must refuse before connecting (CVE-2026-142201 in pg <= 8.23.1).
  it('CLI rejects connection strings with encoded NULs', () => {
    const r = spawnSync(
      process.execPath,
      ['--import', 'tsx', fileURLToPath(new URL('../src/cli.ts', import.meta.url)), sample, '--postgres', 'postgres://u:p@127.0.0.1:1/db?application_name=x%00search_path%00evil'],
      { encoding: 'utf8' },
    );
    expect(r.status).not.toBe(0);
    expect(r.stderr).toMatch(/must not contain NUL/);
  });

  it('loads from the CLI', async (ctx) => {
    if (!available) return ctx.skip();
    const out = execFileSync(
      process.execPath,
      ['--import', 'tsx', fileURLToPath(new URL('../src/cli.ts', import.meta.url)), sample, '--postgres', url, '--table', 'tsm_cli_schema.cli', '--mode', 'points', '-m', 'logs'],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
    );
    expect(out).toBe('');
    const r = await pool!.query(`SELECT value #>> '{}' AS v FROM tsm_cli_schema.cli ORDER BY time_ns LIMIT 6`);
    expect(r.rows.map((x) => x.v)).toEqual(['hello', '', 'world', 'hello', 'hello', 'unicode ✓ ünïcödé 日本語 🚀']);
  });
});
