import test from 'node:test';
import assert from 'node:assert/strict';
import { draftPeriodCopy, formatReportDate, plannedRange } from './reportDates.js';

const dateRange = { startDate: '2026-11-01T00:00:00.000Z', endDate: '2026-11-30T23:59:59.999Z' };

test('every date on the page uses one format', () => {
  assert.equal(formatReportDate('2026-11-24T10:00:00.000Z', 'en'), '24 Nov 2026');
  assert.equal(formatReportDate('nonsense', 'en'), '');
  assert.deepEqual(draftPeriodCopy({ reportType: 'weekly', period: 'Week of 01/11/2026', dateRange }, 'en'), {
    key: 'periodWeekOf', params: { date: '1 Nov 2026' }
  });
  assert.deepEqual(draftPeriodCopy({ reportType: 'custom', dateRange }, 'en').params, {
    start: '1 Nov 2026', end: '30 Nov 2026'
  });
  assert.deepEqual(draftPeriodCopy({ reportType: 'monthly', dateRange }, 'en'), { text: 'November 2026' });
  assert.deepEqual(draftPeriodCopy({ reportType: 'quarterly', dateRange }, 'en').params, { quarter: 4, year: '2026' });
});

test('an old draft without dates keeps the text it was saved with', () => {
  assert.deepEqual(draftPeriodCopy({ reportType: 'weekly', period: 'Week of 01/11/2026' }, 'en'), {
    text: 'Week of 01/11/2026'
  });
});

test('a custom period waits for both dates', () => {
  assert.equal(plannedRange('custom', { startDate: '2026-11-01', endDate: '' }), null);
  assert.equal(plannedRange('custom', { startDate: '2026-11-01', endDate: '2026-11-09' }).end.getDate(), 9);
});
