import test from 'node:test';
import assert from 'node:assert/strict';

import { buildExplanationLetterReport, lettersMoved, lettersNamedIn } from '../services/explanationLetterReport.js';
import { buildServedQuestion } from '../services/practiceServing.js';

const options = ['It shows time.', 'It shows a feeling.', 'It joins a dependent clause.', 'It joins two independent clauses.']
    .map((text, index) => ({ label: 'ABCD'[index], text }));
const stored = {
    _id: 'q1', questionText: 'What does "After" do in this sentence?', questionType: 'multiple_choice', options, correctAnswer: 'C',
    explanation: 'It tells us when. Option D joins two independent clauses, so it is wrong.'
};
const plain = { ...stored, _id: 'q2', explanation: 'It tells us when the children ran.' };

const query = (rows) => {
    const chain = { select: () => chain, lean: () => chain, then: (resolve) => resolve(rows) };
    chain.cursor = () => rows;
    return chain;
};

test('only a letter that names a choice is found', () => {
    assert.deepEqual(lettersNamedIn('Option D joins two clauses. Choices A and B show time.'), ['A', 'B', 'D']);
    assert.deepEqual(lettersNamedIn('The correct answer is C. (B) is incorrect.'), ['B', 'C']);
    assert.deepEqual(lettersNamedIn('(D) joins two clauses.'), ['D']);
    assert.deepEqual(lettersNamedIn('Options A, B, and D are wrong.'), ['A', 'B', 'D']);
    for (const words of ['A conjunction joins words.', 'Vitamin C is good.', 'This is a good answer. A noun names a thing.', 'The answer is a verb.', '', null]) {
        assert.deepEqual(lettersNamedIn(words), [], String(words));
    }
});

test('the choices are mixed after the explanation is written, and its letters stay as they were', () => {
    const served = Array.from({ length: 24 }, (_, index) => (
        buildServedQuestion({ stored, assignmentId: 'practice', standard: null, number: index + 1 })
    ));
    assert.ok(served.every((question) => question.explanation === stored.explanation));
    assert.ok(served.some((question) => lettersMoved(question, stored)));
});

test('the report counts questions and answers, and never writes', async () => {
    const moved = { ...stored, assignment: 'practice', questionId: 'q1', options: [...options].reverse().map((option, index) => ({ label: 'ABCD'[index], text: option.text })) };
    const models = {
        School: { find: () => query([{ _id: 'school', name: 'AMLY' }]) },
        StandardQuestionPool: { find: () => query([{ _id: 'pool', assignment: 'practice', questions: [stored, plain, { ...stored, _id: 'q3', questionType: 'true_false' }] }]) },
        StandardAssignment: { find: () => query([{ _id: 'practice', title: 'Conjunctions', class: 'class' }]) },
        Class: { find: () => query([{ _id: 'class', name: '5-R' }]) },
        PracticeAttempt: {
            find: () => query([moved, { ...stored, assignment: 'practice', questionId: 'q1' }, { ...plain, assignment: 'practice', questionId: 'q2' }])
        }
    };
    const [school] = await buildExplanationLetterReport({ models });
    assert.equal(school.choiceCount, 2);
    assert.deepEqual(school.rows.map(({ title, className, questions, answerCount, movedCount }) => [title, className, questions.length, answerCount, movedCount]), [
        ['Conjunctions', '5-R', 1, 2, 1]
    ]);
});
