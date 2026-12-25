import test from 'node:test';
import assert from 'node:assert/strict';
import { clockTime, partState, textPieces } from './aloudView.js';

const part = (extra = {}) => ({ available: true, progress: { goalMet: false }, ...extra });

test('a part number shows done, current, not started or not available', () => {
  assert.equal(partState(part(), true), 'current');
  assert.equal(partState(part(), false), 'open');
  assert.equal(partState(part({ progress: { goalMet: true } }), false), 'finished');
  assert.equal(partState(part({ available: false }), false), 'gone');
});

test('the yellow word follows the word times, inside plain text and inside a help word', () => {
  const tax = { original: 'tax' };
  const text = 'The tax was new.';
  const at = (index) => textPieces(text, [tax], index);
  assert.equal(at(0).map((piece) => piece.text).join(''), text);
  assert.deepEqual(at(0).filter((piece) => piece.current).map((piece) => piece.text), ['The']);
  assert.deepEqual(at(1).filter((piece) => piece.current).map((piece) => [piece.text, piece.word]), [['tax', tax]]);
  assert.equal(at(3).map((piece) => piece.text).join(''), text);
});

test('browser speech has no word times, so no word is yellow', () => {
  assert.ok(textPieces('The tax was new.', [], -1).every((piece) => !piece.current));
});

test('recording time reads as minutes and seconds', () => {
  assert.equal(clockTime(75), '01:15');
});
