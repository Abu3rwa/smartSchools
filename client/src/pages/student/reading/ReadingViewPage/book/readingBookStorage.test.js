import test from 'node:test';
import assert from 'node:assert/strict';
import { readLastPage, readReadingPlace, writeLastPage, writeReadingPlace } from './readingBookStorage.js';

const store = new Map();
globalThis.window = {
  localStorage: {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, value),
  },
};

test('a place belongs to one student on a shared Chromebook', () => {
  writeReadingPlace('reading', 'amal', { page: 2, total: 6 });
  assert.deepEqual(readReadingPlace('reading', 'amal'), { page: 2, total: 6 });
  assert.equal(readReadingPlace('reading', 'omar'), null);
});

test('a page that cannot exist is not saved or read', () => {
  writeReadingPlace('bad', 'amal', { page: 7, total: 6 });
  assert.equal(readReadingPlace('bad', 'amal'), null);
  store.set('gb.reading.lastPage.old.amal', '3');
  assert.equal(readReadingPlace('old', 'amal'), null);
});

test('the older last-page number still works', () => {
  writeLastPage('reading', 3);
  assert.equal(readLastPage('reading'), 3);
  assert.deepEqual(readReadingPlace('reading', 'amal'), { page: 2, total: 6 });
});
