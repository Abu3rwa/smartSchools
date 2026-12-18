import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildMissedQuestionView } from './missedQuestionView.js';

// The real English strings, so a missing key fails here instead of on screen.
const en = JSON.parse(readFileSync(new URL('../../../../../i18n/locales/en/curriculumLoop.json', import.meta.url), 'utf8'));
const lookup = (key) => key.split('.').reduce((node, part) => node?.[part], en);
const t = (key, params = {}) => {
  const value = lookup(key);
  assert.equal(typeof value, 'string', `missing English string: ${key}`);
  return value.replace(/\{\{(\w+)\}\}/g, (_, name) => String(params[name] ?? ''));
};

const choice = {
  questionKey: 'q1',
  number: 14,
  questionText: 'Which word is a preposition? "The cat jumped onto the table."',
  options: [
    { label: 'A', text: 'cat', isChosen: true, isCorrect: false },
    { label: 'B', text: 'jumped', isChosen: false, isCorrect: false },
    { label: 'C', text: 'onto', isChosen: false, isCorrect: true },
    { label: 'D', text: 'table', isChosen: false, isCorrect: false }
  ],
  optionsMissing: false,
  isBlank: false,
  chosenAnswer: 'A. cat',
  correctAnswer: 'C. onto'
};

test('multiple choice: every option in order, the student pick in red, the answer in green, each spoken in full', () => {
  const view = buildMissedQuestionView(choice, t);
  assert.equal(view.kind, 'choice');
  assert.equal(view.heading, 'Question 14');
  assert.equal(view.stem, choice.questionText);
  assert.deepEqual(view.options.map((option) => option.label), ['A', 'B', 'C', 'D']);
  assert.deepEqual(view.options.map((option) => option.state), ['wrong', 'plain', 'correct', 'plain']);
  assert.deepEqual(view.options.map((option) => option.icon), ['✗', '', '✓', '']);
  assert.equal(view.options[0].aria, "Option A, cat, Student's answer, incorrect");
  assert.equal(view.options[2].aria, 'Option C, onto, Correct answer');
  assert.deepEqual(view.options[0].notes, ["Student's answer"]);
  assert.deepEqual(view.options[2].notes, ['Correct answer']);
  assert.equal(view.summary, "Student's answer: A. cat · Correct answer: C. onto");
  assert.deepEqual(view.answerBoxes, []);
  assert.equal(view.note, '');
});

test('blank answer: shows "No answer" in a red box and in the summary, and the correct option stays marked', () => {
  const view = buildMissedQuestionView({ ...choice, number: null, isBlank: true, chosenAnswer: '', options: choice.options.map((option) => ({ ...option, isChosen: false })) }, t, { ordinal: 2 });
  assert.equal(view.heading, 'Missed question 2');
  assert.equal(view.blank, true);
  assert.deepEqual(view.answerBoxes, [{ tone: 'wrong', icon: '✗', label: "Student's answer", text: 'No answer', blank: true }]);
  assert.equal(view.summary, "Student's answer: No answer · Correct answer: C. onto");
  assert.equal(view.options.find((option) => option.state === 'correct').label, 'C');
  assert.equal(view.options.some((option) => option.state === 'wrong'), false);
});

test('missing options: shows the answers we have and the note, never an empty card', () => {
  const view = buildMissedQuestionView(
    { questionKey: 'old', number: 3, questionText: 'Old import question', options: [], optionsMissing: true, isBlank: false, chosenAnswer: 'C', correctAnswer: 'B' },
    t
  );
  assert.equal(view.kind, 'unavailable');
  assert.equal(view.options.length, 0);
  assert.equal(view.note, 'Options not available for this question.');
  assert.deepEqual(view.answerBoxes.map((box) => [box.tone, box.icon, box.label, box.text]), [
    ['wrong', '✗', "Student's answer", 'C'],
    ['correct', '✓', 'Correct answer', 'B']
  ]);
  assert.equal(view.summary, "Student's answer: C · Correct answer: B");
});

test('open questions: the student answer in a red box and the expected answer in a green box', () => {
  const view = buildMissedQuestionView(
    { questionKey: 's', questionText: 'Name a preposition.', options: [], optionsMissing: false, isBlank: false, chosenAnswer: 'the cat', correctAnswer: 'onto' },
    t
  );
  assert.equal(view.kind, 'open');
  assert.equal(view.note, '');
  assert.deepEqual(view.answerBoxes.map((box) => [box.tone, box.label, box.text]), [
    ['wrong', "Student's answer", 'the cat'],
    ['correct', 'Expected answer', 'onto']
  ]);
});

test('a card with only a question key and nothing else still has a stem and a summary', () => {
  const view = buildMissedQuestionView({ questionKey: 'q9' }, t);
  assert.equal(view.stem, 'q9');
  assert.equal(view.summary, "Student's answer: No answer");
  assert.equal(view.kind, 'open');
});
