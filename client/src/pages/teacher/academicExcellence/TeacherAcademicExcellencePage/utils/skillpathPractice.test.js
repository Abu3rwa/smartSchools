import test from 'node:test';
import assert from 'node:assert/strict';
import { practiceLines, practiceNoteKey, practiceOf, practiceSentence } from './skillpathPractice.js';

const t = (key, values = {}) => [key.split('.').pop(), ...Object.values(values)].join(' ');
const cell = (answered, right) => ({ skillpath: { answered, right } });

test('practice on all the standards of a row adds up', () => {
  assert.deepEqual(practiceOf([cell(10, 5), null, {}, cell(8, 8)]), { answered: 18, right: 13, percent: 72 });
  assert.deepEqual(practiceOf(cell(6, 5)), { answered: 6, right: 5, percent: 83 });
});

test('a few answers say so instead of showing a percent', () => {
  assert.equal(practiceOf([cell(4, 4)]).percent, null);
  assert.deepEqual(practiceLines(practiceOf([cell(4, 4)]), t), { done: 'questions 4', how: 'few' });
  assert.equal(practiceSentence(practiceOf([cell(20, 9)]), t), 'joined questions 20 right 45');
  assert.deepEqual(practiceLines(practiceOf([]), t), { done: 'none', how: '' });
});

test('the note says whether the school counts it', () => {
  assert.match(practiceNoteKey({ countsSkillpath: true }), /noteCounts$/);
  assert.match(practiceNoteKey({}), /note$/);
  assert.match(practiceNoteKey(null), /note$/);
});
