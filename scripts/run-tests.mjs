// Runs every server test file with Node's built-in test runner.
// `node --test tests` stopped working on Node 21+, and glob arguments do not
// work on Node 20, so the file list is built here and passed explicitly.
import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const testsDir = path.join(root, 'tests');
const files = readdirSync(testsDir)
    .filter((name) => /\.test\.m?js$/.test(name))
    .sort()
    .map((name) => path.join('tests', name));

if (files.length === 0) {
    console.error('No test files found in tests/');
    process.exit(1);
}

const result = spawnSync(process.execPath, ['--test', ...process.argv.slice(2), ...files], {
    cwd: root,
    stdio: 'inherit',
});
process.exit(result.status ?? 1);
