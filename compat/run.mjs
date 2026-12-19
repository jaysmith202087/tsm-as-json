#!/usr/bin/env node
// Compatibility suite: installs the packed tarball (exactly what npm users get) into
// real TypeScript, React, Vue and Angular projects, builds them, and checks that the
// built apps actually decode a TSM file in headless Chrome.
//
//   node compat/run.mjs              # everything
//   node compat/run.mjs ts react     # a subset: ts | react | vue | angular
//
// Env: TS_VERSIONS="4.7 5.0 5.9 6.0 7.0 7.1"  CHROME=/path/to/chrome
import { execFileSync, spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const root = resolve(here, '..');
const sample = join(root, 'test/fixtures/sample.tsm');
const EXPECTED = 'series=12 points=4400 first=2025-12-11T00:00:00Z max=18446744073709551615';
const only = new Set(process.argv.slice(2));
const want = (name) => only.size === 0 || only.has(name);
const results = [];

const sh = (cmd, args, cwd, extraEnv = {}) =>
  execFileSync(cmd, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8', env: { ...process.env, ...extraEnv } });

function step(name, fn) {
  const started = Date.now();
  try {
    const detail = fn();
    results.push({ name, ok: true, detail: detail ?? '', ms: Date.now() - started });
    console.log(`✔ ${name}${detail ? `  (${detail})` : ''}`);
  } catch (err) {
    const out = [err.stdout, err.stderr, err.message].filter(Boolean).join('\n').slice(-3000);
    results.push({ name, ok: false, detail: out, ms: Date.now() - started });
    console.log(`✘ ${name}\n${out}`);
  }
}

// 1. Build + pack
console.log('building and packing…');
sh(process.execPath, ['scripts/build.mjs'], root);
const packDir = join(root, 'compat/.pack');
rmSync(packDir, { recursive: true, force: true });
mkdirSync(packDir, { recursive: true });
const tgz = join(packDir, JSON.parse(sh('npm', ['pack', '--json', '--pack-destination', packDir], root))[0].filename);
console.log(`packed ${tgz}\n`);

// 2. Plain TypeScript across module modes and compiler versions
if (want('ts')) {
  const dir = join(here, 'typescript');
  sh('npm', ['install', '--no-save', '--no-audit', '--no-fund', tgz, '@types/node@^22'], dir);
  const versions = (process.env.TS_VERSIONS ?? '4.7 5.0 5.9 6.0 7.0 7.1').split(/\s+/).filter(Boolean);
  const modes = ['node10', 'node16-cjs', 'node16-esm', 'bundler'];
  for (const v of versions) {
    const major = Number(v.split('.')[0]);
    for (const mode of modes) {
      if (mode === 'node10' && major >= 7) continue; // node10 resolution was removed in TypeScript 7
      if (mode === 'bundler' && major < 5) continue; // bundler resolution arrived in TypeScript 5.0
      step(`TypeScript ${v} · ${mode}`, () => {
        const mdir = join(dir, mode);
        cpSync(join(dir, 'consumer.ts'), join(mdir, 'consumer.ts'));
        const cfg = JSON.parse(readFileSync(join(mdir, 'tsconfig.json'), 'utf8'));
        cfg.files = ['consumer.ts'];
        cfg.compilerOptions.rootDir = '.';
        if (mode === 'node10') {
          if (major >= 6) cfg.compilerOptions.ignoreDeprecations = '6.0';
          else if (major >= 5) cfg.compilerOptions.ignoreDeprecations = '5.0';
          else delete cfg.compilerOptions.ignoreDeprecations;
        }
        writeFileSync(join(mdir, 'tsconfig.gen.json'), JSON.stringify(cfg, null, 2));
        rmSync(join(mdir, 'out'), { recursive: true, force: true });
        sh('npx', ['-y', '-p', `typescript@${v}`, 'tsc', '-p', 'tsconfig.gen.json'], mdir);
        if (cfg.compilerOptions.noEmit) return 'type-checked';
        const out = sh(process.execPath, [join(mdir, 'out/consumer.js'), sample], mdir).trim();
        if (!out.startsWith('ok series=1 last=18446744073709551615')) throw new Error(`unexpected output: ${out}`);
        return 'type-checked + ran';
      });
    }
  }
}

// 3. Framework apps, built for production and run in headless Chrome
const CHROME = process.env.CHROME ?? ['google-chrome', 'chromium', 'chromium-browser'].find((c) => {
  try { sh('which', [c], here); return true; } catch { return false; }
});

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.tsm': 'application/octet-stream', '.ico': 'image/x-icon', '.svg': 'image/svg+xml' };

function serve(dir) {
  return new Promise((ok) => {
    const server = createServer((req, res) => {
      const url = decodeURIComponent((req.url ?? '/').split('?')[0]);
      let file = join(dir, url === '/' ? 'index.html' : url);
      if (!file.startsWith(dir) || !existsSync(file)) file = join(dir, 'index.html');
      res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' });
      res.end(readFileSync(file));
    });
    server.listen(0, '127.0.0.1', () => ok(server));
  });
}

function dumpDom(url) {
  return new Promise((ok, fail) => {
    const p = spawn(CHROME, ['--headless=new', '--no-sandbox', '--disable-gpu', '--virtual-time-budget=15000', '--dump-dom', url]);
    let out = '';
    p.stdout.on('data', (d) => (out += d));
    p.on('error', fail);
    p.on('close', () => ok(out));
  });
}

async function framework(name, dist) {
  const dir = join(here, name);
  step(`${name}: install + production build`, () => {
    sh('npm', ['install', '--no-audit', '--no-fund'], dir);
    sh('npm', ['install', '--no-save', '--no-audit', '--no-fund', tgz], dir);
    sh('npm', ['run', 'build'], dir);
    return 'type-checked + bundled';
  });
  if (!CHROME) {
    results.push({ name: `${name}: runs in browser`, ok: false, detail: 'no Chrome found (set CHROME)' });
    return;
  }
  const started = Date.now();
  const server = await serve(join(dir, dist));
  try {
    const html = await dumpDom(`http://127.0.0.1:${server.address().port}/`);
    const m = /<pre id="result"[^>]*>([^<]*)<\/pre>/.exec(html);
    const got = m?.[1].trim();
    const ok = got === EXPECTED;
    results.push({ name: `${name}: runs in headless Chrome`, ok, detail: got ?? 'no #result element', ms: Date.now() - started });
    console.log(`${ok ? '✔' : '✘'} ${name}: runs in headless Chrome  (${got})`);
  } finally {
    server.close();
  }
}

if (want('react')) await framework('react', 'dist');
if (want('vue')) await framework('vue', 'dist');
if (want('angular')) await framework('angular', 'dist/angular/browser');

const failed = results.filter((r) => !r.ok);
writeFileSync(join(here, '.pack/results.json'), JSON.stringify(results, null, 2));
console.log(`\n${results.length - failed.length}/${results.length} compatibility checks passed`);
process.exitCode = failed.length ? 1 : 0;
