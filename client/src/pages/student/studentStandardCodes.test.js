import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const folder = path.dirname(fileURLToPath(import.meta.url));
const screens = readdirSync(folder, { recursive: true }).map(String).filter((file) => file.endsWith('.jsx'));

test('student screens name the skill in words and never print its code', () => {
  assert.ok(screens.length > 0);
  const printsCode = /formatStandardLabel|\{\s*[\w.?]*standard\?*\.code\s*\}|\$\{[\w.?]*standard\?*\.code\}/;
  const offenders = screens.filter((file) => printsCode.test(readFileSync(path.join(folder, file), 'utf8')));
  assert.deepEqual(offenders, []);
});
