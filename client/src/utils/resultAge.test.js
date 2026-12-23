import assert from 'node:assert/strict';
import test from 'node:test';

import { oldResultDays } from './resultAge.js';

const now = new Date('2026-12-23T10:00:00Z').getTime();

test('a result older than four weeks gives its age in days', () => {
    assert.equal(oldResultDays('2026-11-14T10:00:00Z', { now }), 39);
    assert.equal(oldResultDays(new Date('2026-11-14T10:00:00Z').getTime(), { now }), 39);
});

test('a recent, missing or broken date gives no warning', () => {
    assert.equal(oldResultDays('2026-11-25T10:00:00Z', { now }), 0);
    assert.equal(oldResultDays(null, { now }), 0);
    assert.equal(oldResultDays('not a date', { now }), 0);
});

test('the school can call results old sooner or later', () => {
    assert.equal(oldResultDays('2026-12-10T10:00:00Z', { weeks: 1, now }), 13);
    assert.equal(oldResultDays('2026-11-14T10:00:00Z', { weeks: 6, now }), 0);
});
