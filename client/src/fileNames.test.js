import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const MODULE = /\.(?:mjs|js|jsx|ts|tsx|json)$/;

// Windows ignores letter case, so an import of "./ReadingText" opens
// readingText.js there and the page cannot load.
test('no two modules in a folder differ only by letter case', () => {
  const seen = new Map();
  const clashes = [];
  for (const entry of readdirSync(SRC, { recursive: true })) {
    const file = String(entry).replaceAll('\\', '/');
    if (!MODULE.test(file)) continue;
    const name = file.replace(MODULE, '');
    const key = name.toLowerCase();
    if (seen.has(key) && seen.get(key) !== name) clashes.push(`${seen.get(key)} and ${name}`);
    seen.set(key, name);
  }
  assert.deepEqual(clashes, []);
});
