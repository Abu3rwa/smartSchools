import assert from 'node:assert/strict';
import test from 'node:test';

import { cleanPracticeTitle, getSupportLockView } from './supportLock.js';

const lock = (practice = {}) => ({
    locked: true,
    practiceAssignmentId: 'practice-1',
    practice: { title: 'Commas', questionsDone: 0, questionsTotal: 6, canOpen: true, ...practice }
});

test('a title that starts with "Practice:" does not say it twice', () => {
    assert.equal(cleanPracticeTitle('Practice: Commas'), 'Commas');
    assert.equal(cleanPracticeTitle('practice : Commas'), 'Commas');
    assert.equal(cleanPracticeTitle('Commas'), 'Commas');
    assert.equal(cleanPracticeTitle('Practice makes perfect'), 'Practice makes perfect');
    assert.equal(cleanPracticeTitle(null), '');
});

test('an open or unlinked check has nothing to show', () => {
    assert.equal(getSupportLockView(null), null);
    assert.equal(getSupportLockView({ locked: false, practiceAssignmentId: 'practice-1' }), null);
});

test('a locked check gives the count, the state and the way to the practice', () => {
    assert.deepEqual(getSupportLockView(lock()), {
        canOpen: true,
        title: 'Commas',
        done: 0,
        total: 6,
        started: false,
        practicePath: '/portal/practice/practice-1'
    });
    const started = getSupportLockView(lock({ questionsDone: 4 }));
    assert.equal(started.done, 4);
    assert.equal(started.started, true);
});

test('a practice without a question limit has no total to count to', () => {
    const view = getSupportLockView(lock({ questionsDone: 2, questionsTotal: null }));
    assert.equal(view.total, null);
    assert.equal(view.started, true);
});

test('a practice that cannot be opened gives no path', () => {
    assert.equal(getSupportLockView(lock({ canOpen: false })).practicePath, '');
    assert.equal(getSupportLockView({ locked: true, practiceAssignmentId: 'practice-1' }).canOpen, false);
});
