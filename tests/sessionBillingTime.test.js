import test from 'node:test';
import assert from 'node:assert/strict';

import {
    currentBillingTimeZone,
    isValidTimeZone,
    isoDayInZone,
    parseDayInZone,
    runWithBillingTimeZone,
    startOfDayInZone,
    startOfMonthInZone,
    zonedDateTime
} from '../services/sessionBillingTime.js';

test('a typed day starts at midnight on the user\'s clock', () => {
    // Tripoli is UTC+2 all year.
    assert.equal(parseDayInZone('2026-12-19', false, 'Africa/Tripoli').toISOString(), '2026-12-18T22:00:00.000Z');
    assert.equal(parseDayInZone('2026-12-19', true, 'Africa/Tripoli').toISOString(), '2026-12-19T21:59:59.999Z');
    assert.equal(parseDayInZone('2026-12-19', false, 'UTC').toISOString(), '2026-12-19T00:00:00.000Z');
});

test('a lesson at 1 AM in Tripoli belongs to that day, not the day before', () => {
    const lesson = new Date('2026-12-18T23:30:00Z'); // 01:30 on Dec 19 in Tripoli
    assert.equal(isoDayInZone(lesson, 'Africa/Tripoli'), '2026-12-19');
    assert.equal(isoDayInZone(lesson, 'UTC'), '2026-12-18');
    assert.equal(startOfDayInZone(lesson, 'Africa/Tripoli').toISOString(), '2026-12-18T22:00:00.000Z');
});

test('month boundaries and daylight saving follow the zone', () => {
    assert.equal(startOfMonthInZone(new Date('2026-12-20T10:00:00Z'), 'Africa/Tripoli').toISOString(), '2026-11-30T22:00:00.000Z');
    // London moves to BST on 29 March 2026: midnight on 30 March is 23:00 UTC the day before.
    assert.equal(zonedDateTime(2026, 3, 30, 0, 0, 0, 0, 'Europe/London').toISOString(), '2026-03-29T23:00:00.000Z');
    assert.equal(zonedDateTime(2026, 1, 15, 0, 0, 0, 0, 'Europe/London').toISOString(), '2026-01-15T00:00:00.000Z');
});

test('the request zone is used when none is passed, and bad zones fall back to UTC', () => {
    assert.equal(isValidTimeZone('Africa/Tripoli'), true);
    assert.equal(isValidTimeZone('Mars/Base'), false);
    assert.equal(currentBillingTimeZone(), 'UTC');
    runWithBillingTimeZone('Asia/Riyadh', () => {
        assert.equal(currentBillingTimeZone(), 'Asia/Riyadh');
        assert.equal(parseDayInZone('2026-12-19').toISOString(), '2026-12-18T21:00:00.000Z');
    });
    runWithBillingTimeZone('Mars/Base', () => {
        assert.equal(currentBillingTimeZone(), 'UTC');
    });
});
