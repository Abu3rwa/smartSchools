import test from 'node:test';
import assert from 'node:assert/strict';
import {
  arrowMove,
  classMetShare,
  clampPercent,
  formatDrawerDate,
  neighbourId,
  positionIn,
  teacherCheckScoreOf
} from './cellDrawerPresentation.js';

test('neighbours stop at the ends and ignore ids that are not in the list', () => {
  const order = ['a', 'b', 'c'];
  assert.equal(neighbourId(order, 'b', 1), 'c');
  assert.equal(neighbourId(order, 'b', -1), 'a');
  assert.equal(neighbourId(order, 'a', -1), null);
  assert.equal(neighbourId(order, 'c', 1), null);
  assert.equal(neighbourId(order, 'x', 1), null);
  assert.deepEqual(positionIn(order, 'b'), { index: 2, total: 3 });
  assert.equal(positionIn(order, 'x'), null);
});

test('arrow keys: up/down change student, left/right change standard, mirrored in RTL', () => {
  assert.deepEqual(arrowMove('ArrowDown'), { axis: 'student', step: 1 });
  assert.deepEqual(arrowMove('ArrowUp'), { axis: 'student', step: -1 });
  assert.deepEqual(arrowMove('ArrowRight'), { axis: 'standard', step: 1 });
  assert.deepEqual(arrowMove('ArrowLeft'), { axis: 'standard', step: -1 });
  assert.deepEqual(arrowMove('ArrowRight', { rtl: true }), { axis: 'standard', step: -1 });
  assert.deepEqual(arrowMove('ArrowLeft', { rtl: true }), { axis: 'standard', step: 1 });
  assert.equal(arrowMove('Enter'), null);
});

test('score bar percent is clamped and never invented for missing scores', () => {
  assert.equal(clampPercent(75), 75);
  assert.equal(clampPercent(140), 100);
  assert.equal(clampPercent(-3), 0);
  assert.equal(clampPercent(null), null);
  assert.equal(clampPercent(''), null);
  assert.equal(clampPercent('abc'), null);
});

test('dates read like 8 Nov 2026 and bad dates fall back to the stored day', () => {
  assert.equal(formatDrawerDate('2026-11-08T10:00:00Z', 'en'), '8 Nov 2026');
  assert.equal(formatDrawerDate('', 'en'), '');
  assert.equal(formatDrawerDate('not-a-date', 'en'), 'not-a-date');
});

test('the class line uses the assessed students only', () => {
  assert.deepEqual(classMetShare({ met: 4, notYet: 6, approaching: 3 }), { met: 4, assessed: 13, percent: 31 });
  assert.equal(classMetShare({ met: 0, notYet: 0, approaching: 0 }).percent, null);
  assert.equal(classMetShare(null).percent, null);
});

test('a teacher check percent maps back to its 0–4 score', () => {
  assert.equal(teacherCheckScoreOf({ percent: 75 }), 3);
  assert.equal(teacherCheckScoreOf({ percent: 0 }), 0);
  assert.equal(teacherCheckScoreOf(null), null);
});
