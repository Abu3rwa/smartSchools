import assert from 'node:assert/strict';
import test from 'node:test';

import {
  formatScore,
  isTeachingStatusOn,
  scoreAge,
  scoreCellDescription,
  scoreCellPresentation,
  scoreSourcesNote
} from './unitResultsPresentation.js';

const t = (key, values = {}) => `${key}${Object.keys(values).length ? JSON.stringify(values) : ''}`;

const scored = {
  state: 'scored',
  status: 'approaching',
  percent: 65,
  scale4: 2.6,
  questionsUsed: 20,
  questionsNeeded: 0,
  sourcesUsed: 2,
  sourcesRequested: 2,
  ageDays: 42,
  ageWeeks: 6,
  stale: true
};

test('the switch is read from the results payload', () => {
  assert.equal(isTeachingStatusOn({ teachingStatus: { enabled: true } }), true);
  assert.equal(isTeachingStatusOn({ teachingStatus: { enabled: false } }), false);
  assert.equal(isTeachingStatusOn(null), false);
});

test('scores show two decimals, or a percentage when the school chooses it', () => {
  assert.equal(formatScore(scored), '2.60');
  assert.equal(formatScore({ ...scored, scale4: 0, percent: 0 }), '0.00');
  assert.equal(formatScore(scored, 'percent'), '65%');
  assert.equal(formatScore({ state: 'not_counted' }), '–');
  assert.equal(formatScore(null), '–');
});

test('each status takes its own tone', () => {
  assert.equal(scoreCellPresentation({ ...scored, status: 'not_yet' }).tone, 'beginning');
  assert.equal(scoreCellPresentation(scored).tone, 'developing');
  assert.equal(scoreCellPresentation({ ...scored, status: 'meets' }).tone, 'meets');
  assert.equal(scoreCellPresentation({ ...scored, status: 'exceeds' }).tone, 'exceeds');
  assert.equal(scoreCellPresentation(scored).stale, true);
});

test('a cell with no answers is blank, not zero', () => {
  const presentation = scoreCellPresentation({ state: 'not_counted', scale4: null });
  assert.equal(presentation.symbol, '–');
  assert.equal(presentation.tone, 'none');
});

test('an early read leans toward a status and marks the number as a hint', () => {
  const presentation = scoreCellPresentation({
    ...scored,
    state: 'early_read',
    status: null,
    leaning: 'not_yet',
    scale4: 1.2,
    questionsUsed: 5,
    questionsNeeded: 5
  });
  assert.equal(presentation.earlyRead, true);
  assert.equal(presentation.symbol, '~1.20');
  assert.equal(presentation.leaningKey, 'unitResults.teaching.status.notYet');
});

test('the age reads in weeks, then days, then today', () => {
  assert.deepEqual(scoreAge(scored), {
    key: 'unitResults.teaching.ageWeeks',
    shortKey: 'unitResults.teaching.ageWeeksShort',
    count: 6
  });
  assert.equal(scoreAge({ ...scored, ageWeeks: 0, ageDays: 3 }).count, 3);
  assert.equal(scoreAge({ ...scored, ageWeeks: 0, ageDays: 0 }).shortKey, '');
  assert.equal(scoreAge({ state: 'not_counted' }), null);
});

test('fewer sources than asked for shows "2 of 3 sources"', () => {
  assert.equal(scoreSourcesNote(scored), null);
  assert.deepEqual(scoreSourcesNote({ ...scored, sourcesRequested: 3 }), {
    key: 'unitResults.teaching.sourcesOf',
    used: 2,
    requested: 3
  });
});

test('the cell description joins status, score, age, sources and the fade', () => {
  const text = scoreCellDescription({ ...scored, sourcesRequested: 3 }, t);
  assert.ok(text.startsWith('unitResults.teaching.status.approaching · 2.60'));
  assert.ok(text.includes('unitResults.teaching.ageWeeks{"count":6}'));
  assert.ok(text.includes('unitResults.teaching.sourcesOf{"used":2,"requested":3}'));
  assert.ok(text.endsWith('unitResults.teaching.stale'));
});
