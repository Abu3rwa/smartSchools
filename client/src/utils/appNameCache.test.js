import assert from 'node:assert/strict';
import test from 'node:test';
import { readAppName, saveAppName } from './appNameCache.js';

const memory = () => {
    const values = new Map();
    return { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
};

test('the saved name is fresh for a day and still usable afterwards', () => {
    const storage = memory();
    assert.equal(readAppName(storage), null);
    saveAppName('ClassHope', storage, 0);
    assert.deepEqual(readAppName(storage, 1000), { name: 'ClassHope', isFresh: true });
    assert.deepEqual(readAppName(storage, 25 * 3600 * 1000), { name: 'ClassHope', isFresh: false });
});

test('broken storage never breaks the page', () => {
    assert.equal(readAppName({ getItem: () => '{' }), null);
    saveAppName('X', { setItem: () => { throw new Error('full'); } });
});
