import test from 'node:test';
import assert from 'node:assert/strict';
import { getStandardsColumnRange, getStandardsScrollDistance } from './standardsColumnRange.js';

const columnsAt = (offset, count = 12) => Array.from({ length: count }, (_, index) => ({
  start: 180 + index * 100 - offset,
  end: 280 + index * 100 - offset,
}));

test('reports the standards in view and that more follow', () => {
  assert.deepEqual(getStandardsColumnRange(columnsAt(0), 180, 730), {
    first: 1, last: 5, hasPrevious: false, hasNext: true,
  });
});

test('reports nothing hidden when every standard fits', () => {
  assert.deepEqual(getStandardsColumnRange(columnsAt(0, 5), 180, 730), {
    first: 1, last: 5, hasPrevious: false, hasNext: false,
  });
});

test('next moves the first cut-off standard to the start, and previous returns', () => {
  assert.equal(getStandardsScrollDistance(columnsAt(0), 180, 730, 1), 500);
  assert.equal(getStandardsScrollDistance(columnsAt(500), 180, 730, -1), -500);
});

test('next never skips a standard', () => {
  let offset = 0;
  const seen = new Set();
  for (let step = 0; step < 10; step += 1) {
    const range = getStandardsColumnRange(columnsAt(offset), 180, 730);
    for (let index = range.first; index <= range.last; index += 1) seen.add(index);
    if (!range.hasNext) break;
    offset = Math.min(offset + getStandardsScrollDistance(columnsAt(offset), 180, 730, 1), 650);
  }
  assert.equal(seen.size, 12);
});
