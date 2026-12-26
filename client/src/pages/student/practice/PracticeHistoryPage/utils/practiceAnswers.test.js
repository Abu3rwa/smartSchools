import test from 'node:test';
import assert from 'node:assert/strict';
import { doneAt, groupAnswers } from './practiceAnswers.js';

test('answers are grouped in question order, and an unread one is neither right nor wrong', () => {
    const row = (attemptNumber, isCorrect, status = 'answered') => ({ _id: `a${attemptNumber}`, attemptNumber, isCorrect, status });
    const groups = groupAnswers([row(10, false), row(4, null, 'pending_review'), row(3, false), row(2, true), row(1, true)]);
    const numbers = (list) => list.map((answer) => answer.number);
    assert.deepEqual(numbers(groups.answers), [1, 2, 3, 4, 10]);
    assert.deepEqual([numbers(groups.again), numbers(groups.right), numbers(groups.waiting)], [[3, 10], [1, 2], [4]]);
    assert.deepEqual([groups.marked, groups.allRight], [4, false]);
});

test('partly right and empty answers are looked at again', () => {
    const wrong = { isCorrect: false, status: 'answered', studentAnswer: 'x' };
    const groups = groupAnswers([{ ...wrong, attemptNumber: 1, feedback: 'You filled 1 of 2 blanks correctly.' }, { ...wrong, attemptNumber: 2, studentAnswer: '' }, { ...wrong, attemptNumber: 3, isCorrect: null }]);
    assert.deepEqual(groups.again.map(({ state }) => state), ['partly', 'none']);
    assert.deepEqual([groups.waiting.length, groups.marked], [1, 2]);
});

test('every answer is right only when none waits for the teacher', () => {
    const right = { isCorrect: true, status: 'answered' };
    assert.equal(groupAnswers([right, right]).allRight, true);
    assert.equal(groupAnswers([right, { isCorrect: null, status: 'pending_review' }]).allRight, false);
    assert.deepEqual([groupAnswers([]).allRight, groupAnswers(null).answers], [false, []]);
    assert.deepEqual(groupAnswers([{ ...right, _id: 'new' }, { ...right, _id: 'old' }]).answers.map(({ id, number }) => [id, number]), [['old', 1], ['new', 2]]);
});

test('the day comes from the last answer', () => {
    assert.equal(doneAt([{ answeredAt: '2026-12-25T10:00:00Z' }, { answeredAt: '2026-12-24T10:00:00Z' }, {}]), Date.parse('2026-12-25T10:00:00Z'));
    assert.equal(doneAt([]), null);
});
