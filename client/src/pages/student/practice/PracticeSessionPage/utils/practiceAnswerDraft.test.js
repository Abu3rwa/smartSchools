import assert from 'node:assert/strict';
import test from 'node:test';
import { answerToSend, canSendAtTimeUp, isAnswerReady, lookBackOf } from './practiceAnswerDraft.js';

const options = [{ label: 'A', text: 'run' }, { label: 'B', text: 'table' }, { label: 'C', text: 'chair' }];
const orderingItems = [{ id: 'x', text: 'first' }, { id: 'y', text: 'second' }];

test('every kind of question knows when it can be sent', () => {
    const cases = [
        [{ questionType: 'multiple_choice', options }, '', 'A'],
        [{ questionType: 'true_false', options }, null, 'A'],
        [{ questionType: 'multiple_select', options }, [], ['A']],
        [{ questionType: 'matching', matchingColumns: { terms: ['a', 'c'], choices: ['b', 'd'] } }, [{ left: 'a', right: 'b' }], [{ left: 'a', right: 'b' }, { left: 'c', right: 'd' }]],
        [{ questionType: 'ordering', orderingItems }, ['x'], ['x', 'y']],
        [{ questionType: 'fill_in_blank', questionText: 'A {{b1}}.', blankIds: ['b1'] }, [], [{ id: 'b1', text: 'cat' }]],
        [{ questionType: 'numeric_response' }, ' ', '3'],
        [{ questionType: 'short_answer' }, '  ', 'Because.']
    ];
    for (const [question, early, ready] of cases) {
        assert.equal(isAnswerReady(question, early), false, question.questionType);
        assert.equal(isAnswerReady(question, ready), true, question.questionType);
    }
    assert.equal(answerToSend('  yes '), 'yes');
});

test('when the time is up, the rows already matched are still sent', () => {
    const question = { questionType: 'matching', matchingColumns: { terms: ['a', 'c'], choices: ['b', 'd'] } };
    assert.equal(canSendAtTimeUp(question, [{ left: 'a', right: 'b' }]), true);
    assert.equal(canSendAtTimeUp(question, []), false);
    assert.equal(canSendAtTimeUp({ questionType: 'ordering', orderingItems }, ['x']), false);
    assert.equal(canSendAtTimeUp({ questionType: 'multiple_choice', options }, 'A'), true);
});

test('looking back shows the choices, or the words of the answer', () => {
    const marks = (look) => look.choices.map((row) => `${row.mine ? 'm' : ''}${row.right ? 'r' : ''}`);
    assert.deepEqual(marks(lookBackOf({ question: { questionType: 'multiple_choice', options }, value: 'A', key: 'B' })), ['m', 'r', '']);
    assert.deepEqual(marks(lookBackOf({ question: { questionType: 'multiple_select', options }, value: ['B', 'A'], key: 'B|C' })), ['m', 'mr', 'r']);
    const ordered = lookBackOf({ question: { questionType: 'ordering', orderingItems }, value: ['y', 'x'], answer: 'first > second', kind: 'wrong' });
    assert.deepEqual([ordered.mine.lines, ordered.right.lines], [['second', 'first'], ['first', 'second']]);
    const matched = lookBackOf({ question: { questionType: 'matching' }, value: [{ left: 'a', right: 'b' }], key: 'a::c', kind: 'wrong' });
    assert.deepEqual([matched.mine.lines, matched.right.lines], [['a = b'], ['a = c']]);
});

const blanks = {
    question: { questionType: 'fill_in_blank', questionText: 'He {{b1}} (try), and we {{b2}} (cheer).', blankIds: ['b1', 'b2'] },
    value: [{ id: 'b1', text: 'is trying' }, { id: 'b2', text: 'are cheering' }],
    key: 'b1::tries~does try|b2::are cheering', answer: 'b1: tries; b2: are cheering', kind: 'partly'
};
const parts = [
    { name: 'b1', given: 'is trying', answer: 'tries', right: false },
    { name: 'b2', given: 'are cheering', answer: 'are cheering', right: true }
];

test('looking back at blanks puts every answer in the sentence, with the marks of the server', () => {
    const look = lookBackOf({ ...blanks, parts });
    assert.deepEqual(look.score, { right: 1, total: 2 });
    assert.deepEqual(look.sentence, [{ text: 'He ' }, { part: parts[0] }, { text: ' (try), and we ' }, { part: parts[1] }, { text: ' (cheer).' }]);
});

test('without marks, blanks still show words and never their codes', () => {
    const look = lookBackOf(blanks);
    assert.equal(look.score, undefined);
    assert.deepEqual([look.mine.lines, look.right.lines], [['is trying', 'are cheering'], ['tries', 'are cheering']]);
    assert.doesNotMatch(JSON.stringify(look), /b1|b2|\{\{/);
});

test('looking back at matching and ordering has a row for each part', () => {
    const rows = [{ name: 'jump', given: 'enjoys', answer: 'jumps', right: false }];
    for (const questionType of ['matching', 'ordering']) {
        const look = lookBackOf({ question: { questionType, questionText: 'Do it.', orderingItems: [] }, value: [], parts: rows });
        assert.deepEqual([look.prompt, look.rows, look.score], ['Do it.', rows, { right: 0, total: 1 }]);
    }
});
