import test from 'node:test';
import assert from 'node:assert/strict';

import { uniqueQuestions, wasAskedIn } from '../utils/questionIdentity.js';
import { withoutCode } from '../utils/questionQuality.js';

const choice = (questionText, options, extra = {}) => ({
    questionText, questionType: 'multiple_choice', options: options.map((text, index) => ({ label: 'ABCD'[index], text })), ...extra
});

test('only true copies are removed, and the first one keeps its place', () => {
    const first = choice('Which sentence is correct?', ['We ran.', 'We runned.']);
    const kept = [
        first,
        choice('Which sentence is correct?', ['She ate.', 'She eated.']),
        choice('Which sentence is correct?', ['we ran.', 'We runned.']),
        { ...first, passageText: 'A text about a race.' },
        { questionText: 'True or false: "libya" is written correctly.', questionType: 'true_false', correctAnswer: 'False' },
        { questionText: 'True or false: "Libya" is written correctly.', questionType: 'true_false', correctAnswer: 'True' }
    ];
    const copy = choice('  which sentence is  correct?', ['We runned.', 'We ran.']);
    assert.deepEqual(uniqueQuestions([...kept, copy, first]), kept);
});

test('an older answer without an id or a passage still matches its question', () => {
    const question = choice('Who won?', ['Ali', 'Sara'], { _id: 'q1', passageText: 'Sara won.' });
    const answer = choice('Who won?', ['Sara', 'Ali']);
    assert.equal(wasAskedIn(question, answer), true);
    assert.equal(wasAskedIn(question, { ...answer, passageSnapshot: { text: 'Ali won.' } }), false);
    assert.equal(wasAskedIn({ ...question, questionText: 'Who won the race?' }, { ...answer, questionId: 'q1' }), true);
});

test('a title or skill tag loses the code and keeps the words', () => {
    assert.equal(withoutCode('ELA.5.L.1.A: Joining words', 'ELA.5.L.1.A'), 'Joining words');
    assert.equal(withoutCode('Week 3 (ela.5.l.1.a)', 'ELA.5.L.1.A'), 'Week 3');
    assert.equal(withoutCode('Week 3. Commas!', 'ELA.5.L.1.A'), 'Week 3. Commas!');
});
