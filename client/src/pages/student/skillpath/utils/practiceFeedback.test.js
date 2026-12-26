import assert from 'node:assert/strict';
import test from 'node:test';
import { feedbackFor, marksFor } from './practiceFeedback.js';

const t = (key, values) => (values ? `${key}(${Object.values(values)})` : key);
const item = { type: 'mcq', prompt: 'Pick', options: [{ id: 'a', text: 'run' }, { id: 'b', text: 'table' }, { id: 'c', text: 'jump' }] };
const say = (result, extra = {}) => { const { tone, title, answer, text } = feedbackFor({ item, result, t, ...extra }); return [tone, title, answer, text]; };

test('the first mistake shows only the hint, never the answer', () => {
  const result = { result: 'again', hint: 'A thing.', expected: 'b', explanation: 'Why.' };
  assert.deepEqual(say(result), ['wrong', 'play.notRightAgain', '', 'A thing.']);
  assert.deepEqual(marksFor({ item, answer: '', missed: ['a'], result }), { a: 'wrong' });
});

test('a finished question says what happened and why', () => {
  assert.deepEqual(say({ result: 'right', expected: 'b', explanation: 'Why.' }), ['right', 'play.rightFirst', '', 'Why.']);
  assert.deepEqual(say({ result: 'right', expected: 'b' }, { tryNumber: 2 }), ['right', 'play.rightNow', '', '']);
  assert.deepEqual(say({ result: 'wrong', expected: 'b', explanation: 'Why.' }, { tryNumber: 2 }), ['wrong', 'play.answerIs(table)', '', 'Why.']);
  assert.deepEqual(marksFor({ item, answer: 'c', missed: ['a'], result: { result: 'wrong', expected: 'b' } }), { a: 'wrong', c: 'wrong', b: 'right' });
  assert.deepEqual(marksFor({ item, answer: 'b', missed: ['a'], result: { result: 'right', expected: 'b' } }), { a: 'wrong', b: 'right' });
});

test('a long answer gets its own line, and hidden answers stay hidden', () => {
  const words = 'The rain stopped, and then we all went outside to play.';
  assert.deepEqual(say({ result: 'wrong', expected: words }, { item: { type: 'fill_blank' } }), ['wrong', 'play.answerTitle', words, '']);
  assert.deepEqual(say({ result: 'wrong', expected: '' }), ['wrong', 'play.notRight', '', '']);
  assert.deepEqual(marksFor({ item, answer: 'a', result: { result: 'wrong', expected: '' } }), { a: 'wrong' });
});

test('several answers are each marked', () => {
  const many = { ...item, type: 'multiple_select' };
  assert.deepEqual(marksFor({ item: many, answer: ['a', 'b'], result: { result: 'wrong', expected: 'table; jump' } }), { a: 'wrong', b: 'right', c: 'right' });
  assert.deepEqual(marksFor({ item: many, answer: ['a', 'b'], result: { result: 'again' } }), {});
});
