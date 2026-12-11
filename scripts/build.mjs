// Builds ESM (dist/esm) and CommonJS (dist/cjs) outputs with type declarations.
import { execFileSync } from 'node:child_process';
import { chmodSync, rmSync, writeFileSync, readFileSync } from 'node:fs';

const tsc = (project) => execFileSync(process.execPath, ['node_modules/typescript/bin/tsc', '-p', project], { stdio: 'inherit' });

rmSync('dist', { recursive: true, force: true });
tsc('tsconfig.build.json');
tsc('tsconfig.cjs.json');
// Mark each tree so Node and TypeScript read .js/.d.ts with the right module kind.
writeFileSync('dist/esm/package.json', JSON.stringify({ type: 'module' }) + '\n');
writeFileSync('dist/cjs/package.json', JSON.stringify({ type: 'commonjs' }) + '\n');
// CLI entry: make sure the shebang survived and it is executable.
const cli = 'dist/esm/cli.js';
if (!readFileSync(cli, 'utf8').startsWith('#!')) throw new Error('cli.js lost its shebang');
chmodSync(cli, 0o755);
console.log('built dist/esm and dist/cjs');
