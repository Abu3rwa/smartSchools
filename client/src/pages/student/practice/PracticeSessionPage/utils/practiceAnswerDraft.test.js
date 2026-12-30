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
    assert.equal(lookBackOf({ question: { questionType: 'ordering', orderingItems }, value: ['y', 'x'], answer: 'first' }).mine, '1. second\n2. first');
    assert.equal(lookBackOf({ question: { questionType: 'matching' }, value: [{ left: 'a', right: 'b' }] }).mine, 'a → b');
});
