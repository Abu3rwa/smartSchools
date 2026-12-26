import test from 'node:test';
import assert from 'node:assert/strict';
import { groupMarkedLetters, markSpellingLetters } from './spellingLetters.js';

const marked = (letters, flag) => letters.map((letter) => (letter[flag] ? `[${letter.text}]` : letter.text)).join('');

test('a missed letter is marked in the right word only', () => {
    const result = markSpellingLetters('strawbery', 'strawberry');
    assert.equal(result.missed, 1);
    assert.equal(result.extra, 0);
    assert.equal(marked(result.word, 'missed').replace(/[[\]]/g, ''), 'strawberry');
    assert.equal(result.word.filter((letter) => letter.missed)[0].text, 'r');
    assert.equal(marked(result.typed, 'extra'), 'strawbery');
});

test('an extra letter is marked in the student word only', () => {
    const result = markSpellingLetters('bananna', 'banana');
    assert.equal(result.missed, 0);
    assert.equal(result.extra, 1);
    assert.equal(result.typed.filter((letter) => letter.extra)[0].text, 'n');
    assert.equal(marked(result.word, 'missed'), 'banana');
});

test('a wrong letter is marked on both sides', () => {
    const result = markSpellingLetters('elefant', 'elephant');
    assert.equal(marked(result.word, 'missed'), 'ele[p][h]ant');
    assert.equal(marked(result.typed, 'extra'), 'ele[f]ant');
});

test('swapped letters mark one letter on each side', () => {
    const result = markSpellingLetters('freind', 'friend');
    assert.equal(result.missed, 1);
    assert.equal(result.extra, 1);
    assert.equal(result.same, false);
});

test('capitals, marks and spaces are not mistakes, as in grading', () => {
    assert.equal(markSpellingLetters('Banana', 'banana').same, true);
    assert.equal(markSpellingLetters('  BANANA ', 'banana').same, true);
    assert.equal(markSpellingLetters('dont', "don't").same, true);
    const capital = markSpellingLetters('Bananna', 'banana');
    assert.equal(capital.typed[0].text, 'B', 'what the student wrote keeps its capitals');
    assert.equal(capital.typed[0].extra, false);
    assert.equal(capital.extra, 1);
});

test('a right answer marks nothing', () => {
    const result = markSpellingLetters('giraffe', 'giraffe');
    assert.equal(result.same, true);
    assert.equal(result.missed + result.extra, 0);
});

test('an empty answer marks every letter of the word as missed', () => {
    const result = markSpellingLetters('', 'lion');
    assert.equal(result.missed, 4);
    assert.deepEqual(result.typed, []);
});

test('runs of letters with the same mark are joined', () => {
    const result = markSpellingLetters('elefant', 'elephant');
    assert.deepEqual(groupMarkedLetters(result.word, 'missed'), [
        { text: 'ele', marked: false },
        { text: 'ph', marked: true },
        { text: 'ant', marked: false }
    ]);
    assert.deepEqual(groupMarkedLetters([], 'missed'), []);
});
