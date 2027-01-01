import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeShortcutPaths } from './shortcutUtils.js';

const availablePaths = new Set(['/portal/my-results', '/portal/my-grades']);
const normalize = (rawPaths) => normalizeShortcutPaths({ rawPaths, availablePaths, maxShortcuts: 5 });

test('a shortcut saved under the old results address keeps its place', () => {
    assert.deepEqual(
        normalize(['/portal/practice/sb-results', '/portal/my-grades']),
        ['/portal/my-results', '/portal/my-grades'],
    );
});

test('old and new results addresses give one shortcut', () => {
    assert.deepEqual(normalize(['/portal/my-results', '/portal/practice/sb-results']), ['/portal/my-results']);
});

test('a page the user cannot open is still left out', () => {
    assert.deepEqual(normalize(['/portal/unknown', '/portal/my-grades']), ['/portal/my-grades']);
});

test('old Behavior, PLP and Observation Log shortcuts give staff one Student growth shortcut', () => {
    const saved = { rawPaths: ['/portal/behavior', '/portal/plp', '/portal/plp/logger', '/portal/plp/records'], maxShortcuts: 5 };
    assert.deepEqual(
        normalizeShortcutPaths({ ...saved, availablePaths: new Set(['/portal/student-growth']) }),
        ['/portal/student-growth'],
    );
    assert.deepEqual(normalizeShortcutPaths({ ...saved, availablePaths: new Set(['/portal/plp']) }), ['/portal/plp']);
});
