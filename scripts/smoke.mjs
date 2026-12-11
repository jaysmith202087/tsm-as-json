// Runtime smoke test of the BUILT package (dist/), used to check old Node versions
// (18, 20) where the dev toolchain itself no longer runs.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const sample = new URL('../test/fixtures/sample.tsm', import.meta.url);
const file = sample.pathname;

const esm = await import('../dist/esm/index.js');
const esmNode = await import('../dist/esm/node.js');
const cjs = require('../dist/cjs/index.js');
const cjsNode = require('../dist/cjs/node.js');
require('../dist/cjs/postgres.js');
await import('../dist/esm/postgres.js');

for (const [name, lib, node] of [['esm', esm, esmNode], ['cjs', cjs, cjsNode]]) {
  const doc = await lib.tsmToJSON(new Uint8Array(readFileSync(sample)), { time: 'ns' });
  assert.equal(doc.seriesCount, 12, `${name} series`);
  assert.equal(doc.pointCount, 4400, `${name} points`);
  const net = doc.series.find((s) => s.measurement === 'net');
  assert.equal(net.points.at(-1).value, '18446744073709551615', `${name} uint64`);
  const fromDisk = await node.readTSMFile(file, { measurements: ['logs'] });
  assert.equal(fromDisk.series[0].points[5].value, 'unicode ✓ ünïcödé 日本語 🚀', `${name} strings`);
  const blob = await lib.tsmToJSON(new Blob([readFileSync(sample)]), { measurements: ['single'] });
  assert.equal(blob.series[0].points[0].value, 42.5, `${name} blob`);
}
console.log(`smoke ok on Node ${process.version}`);
