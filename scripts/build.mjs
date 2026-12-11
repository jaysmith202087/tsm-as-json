// Builds ESM (dist/esm) and CommonJS (dist/cjs) outputs with type declarations.
// The CJS build compiles a copy of src/ inside a "type": "commonjs" folder with
// module=nodenext, because TypeScript 7 no longer has node10 resolution.
import { execFileSync } from 'node:child_process';
import { chmodSync, cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

const tsc = (project) => execFileSync(process.execPath, ['node_modules/typescript/bin/tsc', '-p', project], { stdio: 'inherit' });

rmSync('dist', { recursive: true, force: true });
rmSync('.build-cjs', { recursive: true, force: true });

tsc('tsconfig.build.json');

cpSync('src', '.build-cjs/src', { recursive: true, filter: (p) => !p.endsWith('cli.ts') });
writeFileSync('.build-cjs/package.json', JSON.stringify({ type: 'commonjs' }) + '\n');
writeFileSync(
  '.build-cjs/tsconfig.json',
  JSON.stringify({
    extends: '../tsconfig.json',
    compilerOptions: { rootDir: 'src', outDir: '../dist/cjs', typeRoots: ['../node_modules/@types'], declarationMap: false, sourceMap: false },
    include: ['src'],
  }),
);
tsc('.build-cjs/tsconfig.json');
rmSync('.build-cjs', { recursive: true, force: true });

writeFileSync('dist/esm/package.json', JSON.stringify({ type: 'module' }) + '\n');
writeFileSync('dist/cjs/package.json', JSON.stringify({ type: 'commonjs' }) + '\n');
const cli = 'dist/esm/cli.js';
if (!readFileSync(cli, 'utf8').startsWith('#!')) throw new Error('cli.js lost its shebang');
chmodSync(cli, 0o755);
console.log('built dist/esm and dist/cjs');
