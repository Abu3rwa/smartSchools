import test from 'node:test';
import assert from 'node:assert/strict';
import { paginateStory } from '../ReadingViewPage/book/bookPagination.js';
import { pageClips } from './pageClips.js';
import { cleanTextSize, gateProgress, lockedSteps, missedQuestions, nextStep, previousStep, resultMessageKey, storySteps } from './storySteps.js';
import {
  levelChoices,
  pageIndexOf,
  pageText,
  placeInLevel,
  placeOfPage,
  restoredPageIndex,
  sliceSegments,
  storyParagraphs,
  withVocabulary,
  wordsOnPage,
} from './storyText.js';

const flat = (text, targetLevel = 5) => ({ targetLevel, text, sections: [] });
// A stand-in for the browser: a line holds `perLine` characters.
const lines = (perLine) => ({ start, end }) => Math.ceil((end - start) / perLine);
const wordsOf = (text) => text.split(/\s+/).filter(Boolean);
const LONG = Array.from({ length: 14 }, (_, index) => (
  `Paragraph ${index} starts here. It costs $3.14 in the U.S. today... "Really?" asked Sam. ${'Many small words fill this line. '.repeat(index % 5)}`
)).join('\n\n');
const ARABIC = Array.from({ length: 9 }, (_, index) => (
  `ذهب الولد رقم ${index} إلى المدرسة۔ هل عاد إلى البيت؟ نعم، عاد في المساء. ${'ثم قرأ كتابًا جديدًا عن البحر. '.repeat(index % 4)}`
)).join('\n\n');

test('every word appears once, in order, at every text size and screen size', () => {
  for (const text of [LONG, ARABIC]) {
    const paragraphs = storyParagraphs(flat(text));
    for (const perLine of [24, 38, 52, 70, 88]) {
      for (const pageHeight of [6, 11, 16]) {
        const pages = paginateStory(paragraphs, lines(perLine), { pageHeight, gap: 0.5 });
        assert.deepEqual(wordsOf(pages.map(pageText).join(' ')), wordsOf(text), `${perLine}/${pageHeight}`);
        pages.forEach((page) => {
          const used = page.reduce((sum, slice) => sum + lines(perLine)(slice), 0) + (page.length - 1) * 0.5;
          assert.ok(used <= pageHeight, 'a page is never taller than the space');
        });
      }
    }
  }
});

test('a sentence stays whole unless it is taller than a page', () => {
  const [first, second] = paginateStory(
    storyParagraphs(flat('One two three. Four five six. Seven eight nine.')),
    lines(10),
    { pageHeight: 3 },
  );
  assert.equal(pageText(first), 'One two three. Four five six.');
  assert.equal(pageText(second), 'Seven eight nine.');
  const long = paginateStory(storyParagraphs(flat('one two three four five six')), lines(8), { pageHeight: 1 });
  assert.deepEqual(long.map(pageText), ['one two', 'three', 'four', 'five six']);
});

test('a word pair with help is not split between pages', () => {
  const [paragraph] = withVocabulary(storyParagraphs(flat('aaa stamp law bbb')), [{ original: 'stamp law' }]);
  const pages = paginateStory([paragraph], lines(9), { pageHeight: 1 });
  assert.deepEqual(pages.map(pageText), ['aaa', 'stamp law', 'bbb']);
});

test('paragraph numbers follow the whole story and stay the same across pages', () => {
  const paragraphs = storyParagraphs(flat(LONG));
  assert.deepEqual(paragraphs.map(({ number }) => number), Array.from({ length: 14 }, (_, index) => index + 1));
  const numberOf = (perLine) => {
    const seen = new Map();
    paginateStory(paragraphs, lines(perLine), { pageHeight: 8 }).flat().forEach(({ paragraph }) => {
      seen.set(paragraph.text, paragraph.number);
    });
    return [...seen];
  };
  assert.deepEqual(numberOf(30), numberOf(80));
});

test('a section can hold several paragraphs and shows its title once', () => {
  const paragraphs = storyParagraphs({
    targetLevel: 5,
    sections: [{ order: 1, title: 'Start', text: 'First.\n\n Second.' }, { order: 2, title: '', text: 'Third.' }],
  });
  assert.deepEqual(paragraphs.map(({ number, title, blockKey, text }) => [number, title, blockKey, text]), [
    [1, 'Start', 's-1', 'First.'],
    [2, '', 's-1', 'Second.'],
    [3, '', 's-2', 'Third.'],
  ]);
  assert.equal('First.\n\n Second.'.slice(paragraphs[1].blockStart), 'Second.');
});

test('words are tappable, listed once, and never doubled in the text', () => {
  const tax = { original: 'tax', simple: 'money' };
  const [paragraph] = withVocabulary(storyParagraphs(flat('The tax was a new tax.')), [tax]);
  const slice = { paragraph, start: 0, end: paragraph.text.length };
  const segments = sliceSegments(slice);
  assert.equal(segments.map(({ text }) => text).join(''), paragraph.text);
  assert.equal(segments.filter(({ word }) => word === tax).length, 2);
  assert.deepEqual(wordsOnPage([slice]), [tax]);
});

test('a new text size keeps the student at the same paragraph', () => {
  const paragraphs = storyParagraphs(flat(LONG));
  const small = paginateStory(paragraphs, lines(80), { pageHeight: 8 });
  const place = placeOfPage(small[2]);
  const big = paginateStory(paragraphs, lines(30), { pageHeight: 8 });
  const page = big[pageIndexOf(big, place)];
  assert.ok(page.some(({ paragraph, start, end }) => paragraph.number === place.number && start <= place.offset && end >= place.offset));
  assert.equal(pageIndexOf(small, place), 2);
  assert.equal(pageIndexOf(small, null), 0);
});

test('another level opens at the same part of the story', () => {
  assert.deepEqual(placeInLevel({ number: 5, offset: 12 }, 8, 8), { number: 5, offset: 0 });
  assert.deepEqual(placeInLevel({ number: 5, offset: 0 }, 8, 4), { number: 3, offset: 0 });
  assert.equal(placeInLevel({ number: 9, offset: 0 }, 9, 3).number, 3);
});

test('the saved page is restored, and moved when the number of pages changed', () => {
  assert.equal(restoredPageIndex({ page: 2, total: 6 }, 6), 1);
  assert.equal(restoredPageIndex({ page: 3, total: 6 }, 12), 5);
  assert.equal(restoredPageIndex({ page: 9 }, 4), 3);
  assert.equal(restoredPageIndex(null, 4), 0);
});

test('both lock choices: quiz only leaves Think open', () => {
  assert.deepEqual(lockedSteps({ gateEnabled: true, lockScope: 'quiz' }), { think: false, check: true });
  assert.deepEqual(lockedSteps({ gateEnabled: true, lockScope: 'quiz_and_thinking' }), { think: true, check: true });
  assert.deepEqual(lockedSteps({ gateEnabled: false, lockScope: 'quiz_and_thinking' }), { think: false, check: false });
});

test('finishing needs the time and the last page', () => {
  assert.deepEqual(gateProgress({ requiredSeconds: 40, elapsedSeconds: 10, reachedEnd: true }), { remaining: 30, percent: 25, canFinish: false });
  assert.equal(gateProgress({ requiredSeconds: 40, elapsedSeconds: 41, reachedEnd: false }).canFinish, false);
  assert.equal(gateProgress({ requiredSeconds: 40, elapsedSeconds: 41, reachedEnd: true }).canFinish, true);
});

test('steps a reading does not have are left out', () => {
  assert.deepEqual(storySteps({ thinking: 2, quiz: 3 }), ['read', 'think', 'check', 'result']);
  assert.deepEqual(storySteps({ thinking: 0, quiz: 3 }), ['read', 'check', 'result']);
  assert.deepEqual(storySteps({}), ['read', 'result']);
  assert.equal(nextStep(['read', 'check', 'result'], 'read'), 'check');
  assert.equal(previousStep(['read', 'check', 'result'], 'check'), 'read');
});

test('text size stays between 16 and 26', () => {
  assert.equal(cleanTextSize(null), 20);
  assert.equal(cleanTextSize('22'), 22);
  assert.equal(cleanTextSize(12), 16);
  assert.equal(cleanTextSize(40), 26);
});

test('the result message follows the score', () => {
  assert.equal(resultMessageKey({ correctCount: 9, totalCount: 10 }), 'resultGreat');
  assert.equal(resultMessageKey({ correctCount: 5, totalCount: 10 }), 'resultGood');
  assert.equal(resultMessageKey({ correctCount: 1, totalCount: 10 }), 'resultKeepGoing');
});

test('a page plays whole recordings, or only its own seconds of one', () => {
  const level = flat('One two three. Four five six.\n\nSeven eight.');
  const paragraphs = storyParagraphs(level);
  const times = (count) => Array.from({ length: count }, (_, index) => [index, index + 0.8]);
  const parts = [
    { key: 'p-0', text: 'One two three. Four five six.', level: 5, wordTimes: times(6) },
    { key: 'p-1', text: 'Seven eight.', level: null, wordTimes: times(2) },
  ];
  const all = paragraphs.map((paragraph) => ({ paragraph, start: 0, end: paragraph.text.length }));
  assert.deepEqual(pageClips({ page: all, level, parts }), parts);
  const second = [{ paragraph: paragraphs[0], start: 15, end: 29 }];
  const [clip] = pageClips({ page: second, level, parts });
  assert.deepEqual([clip.from, clip.to], [3, 5.8]);
  assert.equal(pageClips({ page: second, level, parts: [{ ...parts[0], wordTimes: [] }] }), null);
  assert.equal(pageClips({ page: all, level, parts: [parts[0]] }), null);
  assert.equal(pageClips({ page: all, level: flat(level.text, 8), parts }), null);
});

test('a text with only its original version shows no grade', () => {
  assert.deepEqual(levelChoices([{ targetLevel: 9 }], 0), []);
  assert.deepEqual(levelChoices([{ targetLevel: 3 }, { targetLevel: 5 }], 1), [
    { index: 0, grade: 3, forYou: false },
    { index: 1, grade: 5, forYou: true },
  ]);
});

test('the result lists only the missed questions, with the student\'s own answer', () => {
  const quiz = [
    { _id: 'a', question: 'One?', options: ['Yes', 'No'] },
    { _id: 'b', question: 'Two?', options: ['Red', 'Blue'] },
  ];
  const results = [{ questionId: 'a', isCorrect: true }, { questionId: 'b', isCorrect: false }];
  assert.deepEqual(missedQuestions(quiz, { a: '0', b: '1' }, results), [
    { key: 'b', index: 1, question: 'Two?', answer: 'Blue' },
  ]);
  assert.deepEqual(missedQuestions(quiz, { a: '0', b: '1' }, null), []);
});
