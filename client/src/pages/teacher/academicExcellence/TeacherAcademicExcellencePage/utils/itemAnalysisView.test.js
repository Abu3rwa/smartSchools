import test from 'node:test';
import assert from 'node:assert/strict';
import {
  barSegments,
  blankAnswerParts,
  displayQuestion,
  itemKey,
  optionLabel,
  questionTypeLabelKey,
  quoteAnswer,
  roundedPercent,
  sortItems,
  splitTemplate,
  stripQuotes
} from './itemAnalysisView.js';

const t = (key, options = {}) => {
  if (key === 'unitResults.itemAnalysis.questionNumber') return `Q${options.number}`;
  if (key === 'unitResults.itemAnalysis.types.multipleChoice') return 'Multiple choice';
  if (key === 'unitResults.itemAnalysis.questionFallback') return 'Question text unavailable';
  return key;
};

test('template blanks render as numbered segments in first-appearance order', () => {
  const segments = splitTemplate('My brother {{b1}} (try) his best, and we {{b2}} (cheer) for him now.');
  assert.deepEqual(segments, [
    { type: 'text', value: 'My brother ' },
    { type: 'blank', id: 'b1', number: 1 },
    { type: 'text', value: ' (try) his best, and we ' },
    { type: 'blank', id: 'b2', number: 2 },
    { type: 'text', value: ' (cheer) for him now.' }
  ]);
});

test('a reused blank id keeps its number', () => {
  const segments = splitTemplate('{{x1}} and {{x1}}');
  assert.deepEqual(segments.filter((segment) => segment.type === 'blank'), [
    { type: 'blank', id: 'x1', number: 1 },
    { type: 'blank', id: 'x1', number: 1 }
  ]);
});

test('text without placeholders is one text segment', () => {
  assert.deepEqual(splitTemplate('Choose the best answer.'), [
    { type: 'text', value: 'Choose the best answer.' }
  ]);
});

test('blank answers parse from the stored pair encodings', () => {
  assert.deepEqual(blankAnswerParts('b1::tried|b2::cheered'), [
    { id: 'b1', number: 1, value: 'tried' },
    { id: 'b2', number: 2, value: 'cheered' }
  ]);
  assert.deepEqual(blankAnswerParts('b1: try; b2: cheer'), [
    { id: 'b1', number: 1, value: 'try' },
    { id: 'b2', number: 2, value: 'cheer' }
  ]);
  assert.deepEqual(blankAnswerParts('1::tried'), [
    { id: '1', number: 1, value: 'tried' }
  ]);
  assert.deepEqual(blankAnswerParts('[{"id":"b1","text":"tried"}]'), [
    { id: 'b1', number: 1, value: 'tried' }
  ]);
});

test('a plain answer is not mistaken for a blank map', () => {
  assert.equal(blankAnswerParts('tried'), null);
  assert.equal(blankAnswerParts('3:1'), null);
  assert.equal(blankAnswerParts(''), null);
});

test('wrapping and doubled quotes collapse to one clean pair', () => {
  assert.equal(stripQuotes('""While the baby…""'), 'While the baby…');
  assert.equal(stripQuotes('“The house was quiet.”'), 'The house was quiet.');
  assert.equal(stripQuotes('plain'), 'plain');
  assert.equal(quoteAnswer('"fixed"'), '“fixed”');
});

test('question display never uses the stored key as text', () => {
  const item = {
    questionKey: '6b0fd236da48b47f40c55dbc',
    questionText: '',
    questionType: 'multiple_choice',
    questionNumber: 4
  };
  const display = displayQuestion(item, t);
  assert.equal(display.hasText, false);
  assert.equal(display.text, '');
  assert.equal(display.fallback, 'Question text unavailable');
  assert.equal(display.meta, 'Q4 · Multiple choice');

  const withText = displayQuestion({ ...item, questionText: 'Which sentence is correct?' }, t);
  assert.equal(withText.hasText, true);
  assert.equal(withText.text, 'Which sentence is correct?');
});

test('type keys cover the authored and legacy question types', () => {
  assert.equal(questionTypeLabelKey('multiple_choice'), 'unitResults.itemAnalysis.types.multipleChoice');
  assert.equal(questionTypeLabelKey('mcq'), 'unitResults.itemAnalysis.types.multipleChoice');
  assert.equal(questionTypeLabelKey('fill_in_blank'), 'unitResults.itemAnalysis.types.fillInBlank');
  assert.equal(questionTypeLabelKey('nonsense'), '');
});

test('percentages round to whole numbers and the bar splits accordingly', () => {
  assert.equal(roundedPercent(76.92), 77);
  assert.equal(roundedPercent(undefined), 0);
  assert.deepEqual(barSegments({ incorrectPercent: 76.92 }), { incorrect: 77, correct: 23 });
});

test('option labels come from letter-labelled options only', () => {
  const item = { options: [{ label: 'A', text: 'tried' }, { label: '3', text: 'cheered' }] };
  assert.equal(optionLabel(item, 'tried'), 'A');
  assert.equal(optionLabel(item, 'cheered'), '');
  assert.equal(optionLabel(item, 'missing'), '');
});

test('sorting by quiz order follows question numbers and keeps unnumbered items last', () => {
  const rows = sortItems([
    { questionKey: 'c', questionNumber: 3 },
    { questionKey: 'a', questionNumber: null },
    { questionKey: 'b', questionNumber: 1 }
  ], 'order');
  assert.deepEqual(rows.map((row) => row.questionKey), ['b', 'c', 'a']);
});

test('default sorting is most incorrect first and does not mutate the input', () => {
  const input = [
    { questionKey: 'a', incorrectPercent: 20, answers: 5 },
    { questionKey: 'b', incorrectPercent: 80, answers: 5 }
  ];
  const rows = sortItems(input);
  assert.deepEqual(rows.map((row) => row.questionKey), ['b', 'a']);
  assert.deepEqual(input.map((row) => row.questionKey), ['a', 'b']);
});

test('item keys fall back to an index, never to an empty value', () => {
  assert.equal(itemKey({ questionKey: 'q1' }, 4), 'q1');
  assert.equal(itemKey({}, 4), 'item-4');
});
