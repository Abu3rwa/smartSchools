import test from 'node:test';
import assert from 'node:assert/strict';

import { forgetRecentResults, recallRecent, rememberRecent } from './recentCurriculumResults.js';

const MINUTE = 60 * 1000;

test('results come back only for the person who opened them', () => {
  const teacher = { id: 'u1' };
  rememberRecent(teacher, 'unit', 'theirs');
  assert.equal(recallRecent(teacher, 'unit'), 'theirs');
  assert.equal(recallRecent({ id: 'u1' }, 'unit'), null, 'a new sign-in starts empty');
  assert.equal(recallRecent(null, 'unit'), null);
});

test('old results, and results from before a change, are not shown', () => {
  const teacher = {};
  rememberRecent(teacher, 'unit', 'first', 0);
  assert.equal(recallRecent(teacher, 'unit', 10 * MINUTE), 'first');
  assert.equal(recallRecent(teacher, 'unit', 11 * MINUTE), null);

  rememberRecent(teacher, 'unit', 'second');
  forgetRecentResults();
  assert.equal(recallRecent(teacher, 'unit'), null);
});

test('only the latest few are kept', () => {
  const teacher = {};
  for (let index = 0; index < 13; index += 1) rememberRecent(teacher, `unit-${index}`, index);
  assert.equal(recallRecent(teacher, 'unit-0'), null);
  assert.equal(recallRecent(teacher, 'unit-12'), 12);
});
