import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const walk = dir => readdirSync(dir, { withFileTypes: true })
  .flatMap(d => (d.isDirectory() ? walk(join(dir, d.name)) : [join(dir, d.name)]));

test('every script and stylesheet is in the offline cache list', () => {
  const sw = readFileSync(join(root, 'sw.js'), 'utf8');
  const listed = new Set([...sw.matchAll(/'([^']+\.(?:js|css))'/g)].map(m => m[1]));
  const files = [...walk(join(root, 'js')), ...walk(join(root, 'css'))]
    .map(f => relative(root, f).replaceAll('\\', '/'));
  for (const f of files) assert.ok(listed.has(f), `${f} is missing from sw.js FILES`);
});
