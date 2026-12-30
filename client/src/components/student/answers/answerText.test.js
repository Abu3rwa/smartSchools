import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    answerInWords, answerState, answerWords, choicesOf, questionWords, reasonOf, rightWords, studentWords, timeParts, timeText
} from './answerText.js';

const options = ['It joins two nouns.', 'It shows a feeling.', 'It joins two clauses.', 'It shows when.']
    .map((text, index) => ({ label: 'ABCD'[index], text }));
const choice = { questionType: 'multiple_choice', options, status: 'answered', isCorrect: false, studentAnswer: 'C', correctAnswer: 'D', correctAnswerDisplay: 'D. It shows when.' };
const linesOf = (words) => words?.lines;

// The real words of the page, with the plural rules of each language.
const wordsIn = (language) => {
    const file = new URL(`../../../i18n/locales/${language}/studentPractice.json`, import.meta.url);
    const all = JSON.parse(readFileSync(file, 'utf8'));
    const rules = new Intl.PluralRules(language);
    return (key, values = {}) => {
        const name = values.count === undefined ? key : `${key}_${rules.select(values.count)}`;
        const found = name.split('.').reduce((part, step) => part?.[step], all);
        assert.equal(typeof found, 'string', `${language} has ${name}`);
        return found.replace(/\{\{(\w+)\}\}/g, (token, field) => values[field]);
    };
};

test('a choice is shown in words, not as a letter', () => {
    assert.deepEqual(linesOf(studentWords(choice)), ['It joins two clauses.']);
    assert.deepEqual(linesOf(rightWords(choice)), ['It shows when.']);
    assert.deepEqual(linesOf(answerWords(choice, 'it shows when.')), ['It shows when.']);
    assert.deepEqual(linesOf(answerWords(choice, 'B. It shows a feeling.')), ['It shows a feeling.']);
});

test('the letter wins when a choice is a letter itself, as in the marking', () => {
    const letters = { ...choice, options: [{ label: 'A', text: 'B' }, { label: 'B', text: 'A' }] };
    assert.deepEqual(linesOf(answerWords(letters, 'A')), ['B']);
});

test('true or false is shown as True or False, with letters or words saved', () => {
    const lettered = { questionType: 'true_false', isCorrect: false, options: [{ label: 'A', text: 'True' }, { label: 'B', text: 'False' }], studentAnswer: 'A', correctAnswer: 'False', correctAnswerDisplay: 'False' };
    assert.deepEqual([linesOf(studentWords(lettered)), linesOf(rightWords(lettered))], [['True'], ['False']]);
    const worded = { ...lettered, options: [{ label: 'False', text: 'False' }, { label: 'True', text: 'True' }], studentAnswer: 'True' };
    assert.deepEqual(linesOf(studentWords(worded)), ['True']);
    assert.deepEqual(linesOf(rightWords({ ...lettered, options: [] })), ['False']);
    assert.deepEqual(choicesOf(lettered), []);
});

test('multiple select shows every picked choice', () => {
    const many = { ...choice, questionType: 'multiple_select', studentAnswer: 'A | C', correctAnswer: 'C|D', correctAnswerDisplay: 'C|D' };
    assert.deepEqual(studentWords(many), { kind: 'lines', lines: ['It joins two nouns.', 'It joins two clauses.'] });
    assert.deepEqual(linesOf(rightWords(many)), ['It joins two clauses.', 'It shows when.']);
    assert.deepEqual(linesOf(answerWords(many, 'B')), ['It shows a feeling.']);
    assert.deepEqual(linesOf(answerWords(many, 'A, C')), ['It joins two nouns.', 'It joins two clauses.']);
    assert.deepEqual(choicesOf(many).map(({ mine, right }) => [mine, right]), [[true, false], [false, false], [true, true], [false, true]]);
});

test('matching shows one line for each pair, also with signs inside the words', () => {
    const matching = {
        questionType: 'matching', status: 'answered', isCorrect: false, correctAnswer: 'and; or::joins words|1 + 1 = 2::a sum|Wow::a feeling',
        studentAnswer: 'and; or = a feeling; 1 + 1 = 2 = a sum; Wow = —',
        correctAnswerDisplay: 'and; or = joins words; 1 + 1 = 2 = a sum; Wow = a feeling'
    };
    assert.deepEqual(studentWords(matching), { kind: 'lines', lines: ['and; or = a feeling', '1 + 1 = 2 = a sum', 'Wow = —'] });
    assert.deepEqual(linesOf(rightWords(matching)), ['and; or = joins words', '1 + 1 = 2 = a sum', 'Wow = a feeling']);
    const unread = { questionType: 'matching', status: 'pending_review', studentAnswer: 'dog = animal; rose = plant' };
    assert.deepEqual(linesOf(studentWords(unread)), ['dog = animal', 'rose = plant']);
});

test('ordering shows the steps in words, never the saved ids', () => {
    const ordering = { questionType: 'ordering', isCorrect: false, correctAnswer: 'i1a>i2b>i3c', correctAnswerDisplay: 'Wake up > Eat > Go', studentAnswer: 'Eat > Wake up > Go' };
    assert.deepEqual(studentWords(ordering), { kind: 'steps', lines: ['Eat', 'Wake up', 'Go'] });
    assert.deepEqual(rightWords(ordering), { kind: 'steps', lines: ['Wake up', 'Eat', 'Go'] });
});

test('fill in the blank shows the words without the names of the blanks', () => {
    const one = { questionType: 'fill_in_blank', isCorrect: false, questionText: 'She {{b1}} home.', correctAnswer: 'b1::has gone~went', correctAnswerDisplay: 'b1: has gone', studentAnswer: 'b1: go: now' };
    assert.deepEqual([studentWords(one), linesOf(rightWords(one))], [{ kind: 'text', lines: ['go: now'] }, ['has gone']]);
    assert.equal(questionWords(one), 'She _____ home.');
    const two = { ...one, questionText: '{{b1}} and {{b2}}', correctAnswer: 'b1::red|b2::blue', correctAnswerDisplay: 'b1: red; b2: blue', studentAnswer: 'b2: blue' };
    assert.deepEqual(studentWords(two), { kind: 'steps', lines: ['—', 'blue'] });
    assert.deepEqual(linesOf(rightWords(two)), ['red', 'blue']);
    assert.equal(questionWords(two), '(1) _____ and (2) _____');
});

test('numbers and written answers stay as they are', () => {
    const number = { questionType: 'numeric_response', isCorrect: false, studentAnswer: '4', correctAnswer: '5 cm', correctAnswerDisplay: '5 cm' };
    assert.deepEqual([linesOf(studentWords(number)), linesOf(rightWords(number))], [['4'], ['5 cm']]);
    assert.deepEqual(linesOf(answerWords({ questionType: 'short_answer' }, 'One line.\nTwo; a > b | c')), ['One line.\nTwo; a > b | c']);
});

test('the saved answer is shown when no choice matches, and nothing when there is none', () => {
    assert.deepEqual(linesOf(answerWords(choice, 'Z')), ['Z']);
    assert.deepEqual(linesOf(rightWords({ ...choice, correctAnswer: 'gone', correctAnswerDisplay: 'gone' })), ['gone']);
    assert.deepEqual(linesOf(answerWords({ questionType: 'fill_in_blank', questionText: 'A ___.' }, 'cat')), ['cat']);
    for (const empty of [null, undefined, '', '  ']) assert.equal(answerWords(choice, empty), null);
});

test('all the choices show which one is right and which one is the student\'s', () => {
    assert.deepEqual(choicesOf(choice).map(({ text, mine, right }) => [text, mine, right]), [
        ['It joins two nouns.', false, false], ['It shows a feeling.', false, false], ['It joins two clauses.', true, false], ['It shows when.', false, true]
    ]);
});

test('an answer waiting for the teacher never shows a right answer', () => {
    const waiting = { ...choice, status: 'pending_review', isCorrect: null, explanation: 'Because.' };
    for (const item of [waiting, { ...waiting, status: 'answered' }]) {
        assert.deepEqual([rightWords(item), choicesOf(item), reasonOf(item)], [null, [], '']);
    }
    assert.deepEqual(linesOf(studentWords(waiting)), ['It joins two clauses.']);
});

test('partly right, no answer and no mark each have their own state', () => {
    const wrong = { ...choice, feedback: 'Your answer is not correct.' };
    assert.equal(answerState({ ...choice, isCorrect: true }), 'right');
    assert.equal(answerState(wrong), 'again');
    assert.equal(answerState({ ...wrong, feedback: 'You matched 1 of 3 pairs.' }), 'partly');
    assert.equal(answerState({ ...wrong, feedback: 'You placed 0 of 3 items correctly.' }), 'again');
    assert.equal(answerState({ ...wrong, studentAnswer: ' ' }), 'none');
    assert.equal(answerState({ ...wrong, isCorrect: null }), 'waiting');
    assert.equal(answerState({ ...wrong, status: 'pending_review' }), 'waiting');
});

test('answers that come without their choices lose the letters', () => {
    const sent = { questionType: 'multiple_select', isCorrect: false, studentAnswer: 'A. red, green, C. blue', correctAnswer: 'B. pink' };
    assert.deepEqual([linesOf(studentWords(sent)), linesOf(rightWords(sent))], [['red, green', 'blue'], ['pink']]);
    assert.deepEqual(linesOf(answerWords({ questionType: 'multiple_choice' }, 'Sara walked.')), ['Sara walked.']);
});

test('a right answer never shows a code or an empty key', () => {
    const keyOnly = (questionType, correctAnswer, more = {}) => linesOf(rightWords({ questionType, correctAnswer, isCorrect: false, ...more }));
    assert.deepEqual(keyOnly('matching', 'dog::animal|rose::plant'), ['dog = animal', 'rose = plant']);
    assert.deepEqual(keyOnly('fill_in_blank', 'b1::has gone~went', { questionText: 'She {{b1}}.' }), ['has gone']);
    assert.equal(keyOnly('ordering', 'i1a>i2b>i3c'), undefined);
    assert.equal(keyOnly('ordering', 'i1a>i2b', { correctAnswerDisplay: 'i1a>i2b' }), undefined);
    assert.equal(keyOnly('short_answer', '—'), undefined);
});

test('time is in seconds and minutes', () => {
    assert.deepEqual(timeParts(84), { minutes: 1, seconds: 24 });
    for (const none of [0, -3, null, undefined, 'x']) assert.equal(timeParts(none), null);
    const en = wordsIn('en');
    assert.deepEqual([1, 41, 60, 84, 121, 0].map((value) => timeText(value, en)), [
        '1 second', '41 seconds', '1 minute', '1 minute 24 seconds', '2 minutes 1 second', ''
    ]);
    assert.equal(timeText(84, wordsIn('ar')), 'دقيقة واحدة و24 ثانية');
});

test('the titles have correct plurals in both languages', () => {
    const [en, ar] = [wordsIn('en'), wordsIn('ar')];
    assert.equal(en('history.again', { count: 1 }), '1 question to look at again');
    assert.equal(en('history.known', { count: 4 }), '4 questions you got right');
    for (const count of [0, 1, 2, 3, 11, 100]) {
        for (const key of ['again', 'known', 'waitingTitle', 'time.seconds', 'time.minutes']) ar(`history.${key}`, { count });
    }
});

test('the card names the right answer in words, never as letters or codes', () => {
    assert.equal(answerInWords({ questionType: 'multiple_select', options }, 'A|C', 'A|C'), 'It joins two nouns.; It joins two clauses.');
    assert.equal(answerInWords({ questionType: 'fill_in_blank', questionText: '{{b1}} {{b2}}' }, 'b1::tries~try|b2::are', 'b1: tries; b2: are'), 'tries; are');
    assert.equal(answerInWords({ questionType: 'matching' }, 'dog::animal', 'dog = animal'), 'dog = animal');
    assert.equal(answerInWords(choice, 'D', 'D. It shows when.'), 'D. It shows when.');
});
