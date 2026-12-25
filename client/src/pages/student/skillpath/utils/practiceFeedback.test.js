import assert from 'node:assert/strict';
import test from 'node:test';
import { feedbackFor } from './practiceFeedback.js';

const t = (key) => key;
const item = { type: 'mcq', prompt: 'Pick', options: [{ id: 'a', text: 'run' }, { id: 'b', text: 'table' }] };
const run = { daily: true, showsAnswers: true };

test('the card names the right answer, and the question can be read again', () => {
  const { card, look } = feedbackFor({ run, item, result: { result: 'wrong', expected: 'b', explanation: 'Why.' }, answer: 'a', number: 3, t });
  assert.deepEqual(card, { kind: 'wrong', number: 3, answer: 'table', explanation: 'Why.', note: 'play.backSoon' });
  assert.deepEqual(look.choices.map((row) => [row.mine, row.right]), [[true, false], [false, true]]);
  const right = feedbackFor({ run, item, result: { result: 'right', expected: 'b' }, answer: 'b', number: 3, t });
  assert.deepEqual([right.card.kind, right.card.answer, right.card.note], ['right', '', '']);
});

test('work with hidden answers has no window to look back', () => {
  const { card, look } = feedbackFor({ run: { daily: false, showsAnswers: false }, item, result: { result: 'wrong', expected: '' }, answer: 'a', number: 1, t });
  assert.deepEqual([card.answer, look], ['', null]);
});

test('other kinds show the words of the answer', () => {
  const words = (type, answer, extra = {}) => feedbackFor({ run, item: { type, prompt: 'x', ...extra }, result: { result: 'wrong', expected: 'e' }, answer, number: 1, t }).look.mine;
  assert.equal(words('multiple_select', ['a', 'b'], { options: item.options }), 'run\ntable');
  assert.equal(words('matching', { cat: 'miaow' }, { matchingLefts: ['cat'] }), 'cat → miaow');
  assert.equal(words('ordering', ['2', '1'], { orderingItems: [{ id: '1', text: 'one' }, { id: '2', text: 'two' }] }), '1. two\n2. one');
  assert.equal(words('fill_blank', ' dog '), 'dog');
});
