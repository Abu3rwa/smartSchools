import test from 'node:test';
import assert from 'node:assert/strict';

import { buildPracticeBuckets, getQuestionProgress, getStatusBadge, isFinished } from './practiceDashboardPresentation.js';

const mastery = (extra = {}) => ({ isMastered: false, masteryStatus: 'in_progress', totalAttempts: 6, ...extra });
const finished = {
  mastery: mastery(),
  practiceConfig: { questionLimit: 6 },
  practiceProgress: { isComplete: true, answered: 6, correct: 4, questionCount: 6 }
};

test('a practice finished at 4 of 6 shows Completed, not Keep Going', () => {
  assert.equal(isFinished(finished), true);
  assert.equal(getStatusBadge(finished).labelKey, 'dashboard.status.completed');
  assert.deepEqual(getQuestionProgress(finished), { total: 6, done: 6, percent: 100 });
});

test('finished work leaves the main list and every counter agrees', () => {
  const started = { mastery: mastery({ totalAttempts: 2 }), practiceProgress: { isComplete: false, answered: 2, questionCount: 4 } };
  const untouched = { mastery: mastery({ masteryStatus: 'not_started', totalAttempts: 0 }) };
  const review = { mastery: mastery({ masteryStatus: 'needs_review' }) };
  const submitted = { mastery: null, assessmentProgress: { isComplete: true } };
  const all = [finished, started, untouched, review, submitted];
  const buckets = buildPracticeBuckets(all);

  assert.deepEqual(buckets.completed, [finished, submitted]);
  assert.deepEqual(buckets.active, [started, untouched, review]);
  assert.deepEqual(buckets.inProgress, [started]);
  assert.deepEqual(buckets.notStarted, [untouched]);
  assert.deepEqual(buckets.needsReview, [review]);
});

test('the length is what the server will ask, not the teacher limit', () => {
  const short = { practiceConfig: { questionLimit: 10 }, practiceProgress: { isComplete: false, answered: 1, questionCount: 4 } };
  assert.deepEqual(getQuestionProgress(short), { total: 4, done: 1, percent: 25 });
  const assessment = { practiceConfig: { questionLimit: 10 }, mastery: { totalAttempts: 5 } };
  assert.deepEqual(getQuestionProgress(assessment), { total: 10, done: 5, percent: 50 });
});
