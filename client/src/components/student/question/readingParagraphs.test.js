import assert from 'node:assert/strict';
import test from 'node:test';
import { needsNumbers, paragraphsOf } from './readingParagraphs.js';

test('a text is cut into its paragraphs', () => {
  assert.deepEqual(paragraphsOf('One.\r\n\r\nTwo,\nstill two.\n\n\nThree.'), ['One.', 'Two,\nstill two.', 'Three.']);
  assert.deepEqual(paragraphsOf('One.\nTwo.'), ['One.', 'Two.']);
  assert.deepEqual(paragraphsOf(null), []);
});

test('a text with its own numbers is not numbered twice', () => {
  assert.equal(needsNumbers(['1. One', '2. Two']), false);
  assert.equal(needsNumbers(['[1] One', '[2] Two']), false);
  assert.equal(needsNumbers(['In 1999 it ran.', 'It slept.']), true);
});
