import test from 'node:test';
import assert from 'node:assert/strict';
import { markedParts, plainText } from './textMarks.js';
import { paragraphsOf, splitLongQuestion, withTitle } from './readingParagraphs.js';

test('bold, italic and underlined words are shown as such, and read aloud without marks', () => {
  assert.deepEqual(markedParts('The **big** <u>dog</u>.').filter((part) => part.bold || part.underline), [
    { text: 'big', bold: true }, { text: 'dog', underline: true }
  ]);
  assert.equal(plainText('The **big** <u>dog</u> &amp; cat<br>ran.'), 'The big dog & cat\nran.');
});

test('other signs stay as the teacher wrote them', () => {
  for (const value of ['2 * 3 * 4', 'Is 3 < 5 and 7 > 6?', '2**3', '<script>alert(1)</script>', '5 ** 2 ** 1']) {
    assert.equal(plainText(value), value);
  }
  assert.equal(plainText('&amp;lt;'), '&lt;');
});

const story = `${'The storm came at night and the sea was loud. '.repeat(6).trim()}\n\n${'The keeper stayed to keep the light on. '.repeat(6).trim()}`;

test('a story inside an old question moves to the reading text', () => {
  const split = splitLongQuestion({ questionType: 'multiple_choice', questionText: `${story}\n\nWhy did the keeper stay?` });
  assert.equal(split.questionText, 'Why did the keeper stay?');
  assert.equal(split.passage.text, story);
  const first = splitLongQuestion({ questionType: 'short_answer', questionText: `Why did the keeper stay?\n\n${story}` });
  assert.equal(first.questionText, 'Why did the keeper stay?');
  assert.equal(paragraphsOf(first.passage.text).length, 2);
});

test('"Read the story." is an instruction, so paragraph 1 stays paragraph 1', () => {
  const split = splitLongQuestion({ questionType: 'short_answer', questionText: `Read the story.\n\n${story}\n\nWhy did the keeper stay?` });
  assert.equal(split.instruction, 'Read the story.');
  assert.equal(split.passage.text, story);
});

test('short questions, fill-in questions and questions with their own text do not change', () => {
  const questions = [
    { questionType: 'short_answer', questionText: 'One line.\n\nWhy?' },
    { questionType: 'fill_in_blank', questionText: `${story}\n\nHe {{b1}}.` },
    { questionType: 'short_answer', questionText: `${story}\n\nWhy?`, passage: { text: 'Own text' } }
  ];
  for (const question of questions) assert.equal(splitLongQuestion(question), question);
});

test('a title line is not counted as paragraph 1, and a poem keeps its first line', () => {
  const prose = `The Last Light\n${'The storm came at night and the sea was loud. '.repeat(4)}`;
  assert.equal(withTitle({ text: prose }).title, 'The Last Light');
  assert.equal(withTitle({ text: `The Last Light\n\n${story}` }).text, story);
  const poem = { text: 'The fog comes\non little cat feet.' };
  assert.equal(withTitle(poem), poem);
});
