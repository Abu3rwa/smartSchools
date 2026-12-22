import test from 'node:test';
import assert from 'node:assert/strict';
import { questionPoints, questionVerdict } from './questionResult.js';

test('questionVerdict reads both quiz sources the same way', () => {
  assert.equal(questionVerdict({ requiresTeacherReview: true, isCorrect: false }), 'review');
  assert.equal(questionVerdict({ isCorrect: true, score: 1 }), 'correct');
  assert.equal(questionVerdict({ isCorrect: false, score: 0.5 }), 'partial');
  assert.equal(questionVerdict({ isCorrect: false, score: 3, maxScore: 4 }), 'partial');
  assert.equal(questionVerdict({ isCorrect: false, score: 0 }), 'incorrect');
  assert.equal(questionVerdict({ isCorrect: null, score: null, studentAnswer: 'Rain' }), 'unmarked');
  assert.equal(questionVerdict({ isCorrect: null, score: null, studentAnswer: '' }), 'unanswered');
});

test('questionPoints shows form points and partial in-app marks only', () => {
  assert.deepEqual(questionPoints({ isCorrect: true, score: 2, maxScore: 2 }), { score: 2, max: 2 });
  assert.deepEqual(questionPoints({ isCorrect: false, score: 0.5 }), { score: 0.5, max: 1 });
  assert.equal(questionPoints({ isCorrect: true, score: 1 }), null);
  assert.equal(questionPoints({ isCorrect: null, score: null, maxScore: 2 }), null);
});
