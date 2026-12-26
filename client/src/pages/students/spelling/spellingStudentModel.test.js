import test from 'node:test';
import assert from 'node:assert/strict';
import { canPlayNewWord, initialTestFlow, testFlowReducer, visibleTestItem } from './spellingTestFlow.js';
import {
    checkedView,
    myWords,
    pastTest,
    pastTests,
    resultLists,
    showWordsToLearn,
    soFar,
    testProgress,
    wordsToLearn
} from './spellingStudentModel.js';

const word = (sequence, text = `word${sequence}`) => ({ sequence, word: text, definition: 'a meaning' });
const run = (actions, state = initialTestFlow) => actions.reduce(testFlowReducer, state);

test('one answer is sent once: a second Check while saving or after checking is ignored', () => {
    const first = run([{ type: 'submit', sequence: 1, item: word(1) }]);
    assert.equal(first.phase, 'saving');
    assert.equal(testFlowReducer(first, { type: 'submit', sequence: 1, item: word(1) }), first, 'second Check while saving');

    const checked = run([{ type: 'saved', checked: { sequence: 1, item: word(1), correct: true } }], first);
    assert.equal(checked.phase, 'checked');
    assert.equal(testFlowReducer(checked, { type: 'submit', sequence: 1 }), checked, 'Check after the result');

    // After Next word, the same word cannot be sent again, even if the store still holds it.
    const next = testFlowReducer(checked, { type: 'next' });
    assert.equal(testFlowReducer(next, { type: 'submit', sequence: 1 }), next);
    assert.equal(visibleTestItem(next, word(1)), null);
});

test('a failed save lets the student try the same word again', () => {
    const failed = run([{ type: 'submit', sequence: 4, item: word(4) }, { type: 'failed' }]);
    assert.equal(failed.phase, 'answer');
    assert.equal(run([{ type: 'submit', sequence: 4 }], failed).phase, 'saving');
});

test('a late save for another word does not change the result on screen', () => {
    const saving = run([{ type: 'submit', sequence: 2, item: word(2) }]);
    assert.equal(testFlowReducer(saving, { type: 'saved', checked: { sequence: 9 } }), saving);
});

test('the next word is not shown or played before Next word', () => {
    const checked = run([
        { type: 'submit', sequence: 1, item: word(1, 'lion') },
        { type: 'saved', checked: { sequence: 1, item: word(1, 'lion'), correct: false } }
    ]);
    // The store already holds word 2 (for example after a check for changes).
    assert.equal(visibleTestItem(checked, word(2, 'camel')).word, 'lion');
    assert.equal(canPlayNewWord(checked, word(2, 'camel')), false);

    const next = testFlowReducer(checked, { type: 'next' });
    assert.equal(visibleTestItem(next, word(2, 'camel')).word, 'camel');
    assert.equal(canPlayNewWord(next, word(2, 'camel')), true);
});

test('Next word does nothing before the answer is checked', () => {
    const saving = run([{ type: 'submit', sequence: 3, item: word(3) }]);
    assert.equal(testFlowReducer(saving, { type: 'next' }), saving);
    assert.equal(testFlowReducer(initialTestFlow, { type: 'next' }), initialTestFlow);
    assert.equal(visibleTestItem(saving, null).sequence, 3, 'the word stays while it saves');
    assert.equal(canPlayNewWord(saving, word(3)), false);
});

test('after a reload the test goes on from the word the server gives', () => {
    assert.equal(visibleTestItem(initialTestFlow, word(19)).sequence, 19);
    assert.equal(canPlayNewWord(initialTestFlow, word(19)), true);
});

test('words to learn are hidden while a test is open', () => {
    assert.equal(showWordsToLearn({ status: 'in-progress' }), false);
    assert.equal(showWordsToLearn({ status: 'completed' }), true);
    assert.equal(showWordsToLearn(null), true);
});

const quiz = {
    status: 'in-progress',
    mode: 'self-serve',
    assessmentType: 'retest-quiz',
    retestQuizItems: Array.from({ length: 10 }, (_, index) => ({ word: `w${index}` })),
    attempts: [
        { sequence: 1, wordSnapshot: 'giraffe', correct: false, studentInput: 'gerafe' },
        { sequence: 2, wordSnapshot: 'banana', correct: true, studentInput: 'banana' }
    ]
};

test('nothing about right or wrong is shown during a graded quiz', () => {
    assert.deepEqual(myWords(quiz), []);
    assert.deepEqual(checkedView({ session: quiz, checked: { correct: false } }), { tone: 'saved', showWord: false });
    assert.deepEqual(checkedView({ session: quiz, checked: { correct: true } }), { tone: 'saved', showWord: false });
    assert.equal(soFar(quiz).showRight, false);
    assert.deepEqual(testProgress(quiz), { kind: 'count', current: 3, total: 10, answered: 2 });
});

test('a graded quiz shows right and wrong once it ends', () => {
    const ended = { ...quiz, status: 'completed' };
    assert.equal(myWords(ended).length, 2);
    assert.equal(resultLists(ended).learn[0].typed, 'gerafe');
    assert.equal(pastTest(ended).quizScore, 50);
});

test('an ordinary test shows right and wrong after each word', () => {
    const session = { ...quiz, assessmentType: 'spelling-assessment', maxMistakesAllowed: 3, mistakeCount: 1 };
    assert.deepEqual(checkedView({ session, checked: { correct: false } }), { tone: 'wrong', showWord: true });
    assert.deepEqual(checkedView({ session, checked: { correct: true } }), { tone: 'right', showWord: false });
    const words = myWords(session);
    assert.deepEqual(words.map((entry) => entry.word), ['banana', 'giraffe'], 'newest first');
    assert.equal(words[1].typed, 'gerafe');
    assert.equal(soFar(session).right, 1);
});

test('mistakes left use dots up to 10 and a bar above', () => {
    assert.equal(testProgress({ status: 'in-progress', maxMistakesAllowed: 10, mistakeCount: 3 }).kind, 'dots');
    const many = testProgress({ status: 'in-progress', maxMistakesAllowed: 15, mistakeCount: 3, attempts: [{}, {}] });
    assert.equal(many.kind, 'bar');
    assert.equal(many.left, 12);
    assert.equal(many.wordNumber, 3);
    assert.equal(testProgress({ status: 'in-progress' }).allowed, 3);
});

test('waiting retests come soonest first, with the meaning when there is one', () => {
    const now = new Date('2026-12-26T09:00:00');
    const list = wordsToLearn([
        { _id: 'b', wordSnapshot: 'banana', dueAt: '2026-12-28T08:00:00' },
        { _id: 'g', wordSnapshot: 'giraffe', dueAt: '2026-12-26T20:00:00', definition: ' a tall animal ' },
        { _id: 'k', wordSnapshot: 'kangaroo', dueAt: '2026-12-20T08:00:00' }
    ], now);
    assert.deepEqual(list.map((entry) => entry.word), ['kangaroo', 'giraffe', 'banana']);
    assert.deepEqual(list.map((entry) => entry.now), [true, true, false]);
    assert.equal(list[1].meaning, 'a tall animal');
    assert.equal(list[2].meaning, '');
});

test('past tests count right, wrong and skipped words, and leave out the open test', () => {
    const history = [
        { _id: '1', status: 'in-progress', attempts: [] },
        { _id: '2', status: 'scheduled', attempts: [] },
        {
            _id: '3',
            status: 'completed',
            mode: 'self-serve',
            curriculumGrade: 'G4',
            startedAt: '2026-11-24T08:00:00Z',
            attempts: [
                { correct: true, studentInput: 'lion' },
                { correct: false, studentInput: 'camal' },
                { correct: false, skipped: true, studentInput: '' }
            ]
        }
    ];
    const past = pastTests(history);
    assert.deepEqual(past.map((entry) => entry._id), ['3']);
    const row = pastTest(past[0]);
    assert.equal(row.right, 1);
    assert.equal(row.wrong, 1);
    assert.equal(row.skipped, 1);
    assert.equal(row.quizScore, null);
    assert.equal(row.grade, 'G4');
});
