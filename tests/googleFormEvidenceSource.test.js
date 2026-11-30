import assert from 'node:assert/strict';
import test from 'node:test';

import { createGoogleFormEvidenceSource } from '../services/curriculumLoop/evidence/googleFormEvidenceSource.js';

const chain = (value) => {
    const wrapper = {
        select: () => wrapper,
        sort: () => wrapper,
        limit: () => wrapper,
        lean: async () => value
    };
    return wrapper;
};

const formAssignment = (overrides = {}) => ({
    _id: 'form-1',
    title: 'Fractions Form quiz',
    assignedDate: '2026-11-01T00:00:00.000Z',
    metadata: {
        googleForm: {
            questions: [
                { questionId: 'q1', title: 'Add fractions', points: 2 },
                { questionId: 'q2', title: 'Subtract fractions', points: 2 },
                { questionId: 'q3', title: 'Word problem', points: 1 }
            ]
        }
    },
    ...overrides
});

const build = ({
    assignments = [formAssignment()],
    tags = [
        { assignment: 'form-1', questionId: 'q1', standard: 'std-1' },
        { assignment: 'form-1', questionId: 'q2', standard: 'std-1' },
        { assignment: 'form-1', questionId: 'q3', standard: 'std-2' }
    ],
    submissions = []
} = {}) => {
    const calls = {};
    return {
        calls,
        models: {
            Assignment: {
                find: (query) => {
                    calls.assignmentQuery = query;
                    return chain(assignments);
                }
            },
            GoogleFormQuestionStandard: {
                find: (query) => {
                    calls.tagQuery = query;
                    return chain(tags);
                }
            },
            GoogleFormSubmission: {
                find: (query) => {
                    calls.submissionQuery = query;
                    return chain(submissions);
                }
            }
        }
    };
};

const scope = {
    schoolId: 'school-1',
    classId: 'class-1',
    subjectId: 'subject-1',
    academicYear: '2026-2027',
    standardIds: ['std-1', 'std-2'],
    studentIds: ['stu-1']
};

const submission = (answers, overrides = {}) => ({
    assignment: 'form-1',
    student: 'stu-1',
    submittedAt: '2026-11-10T09:00:00.000Z',
    answers,
    ...overrides
});

test('sums graded tagged questions per standard into one evidence row each', async () => {
    const { calls, models } = build({
        submissions: [submission([
            { questionId: 'q1', score: 2, correct: true, values: ['3/4'] },
            { questionId: 'q2', score: 1, correct: false, values: ['1/4'] },
            { questionId: 'q3', score: 1, correct: true, values: ['5'] }
        ])]
    });
    const source = createGoogleFormEvidenceSource({ models });

    const result = await source.collect(scope);

    assert.equal(calls.assignmentQuery.assignmentTypeKey, 'google_form');
    assert.deepEqual(calls.assignmentQuery.status, { $ne: 'draft' });

    assert.equal(result.rows.length, 2);
    const std1 = result.rows.find((row) => row.standardId === 'std-1');
    assert.equal(std1.sourceType, 'google_form');
    assert.equal(std1.sourceId, 'form-1');
    assert.equal(std1.earned, 3);
    assert.equal(std1.possible, 4);
    assert.equal(std1.percent, 75);
    assert.equal(std1.precision, 'question');
    assert.equal(std1.scoredPoints, 2);
    assert.equal(std1.purpose, 'unclassified');
    assert.equal(std1.occasionDate, '2026-11-10');
    assert.deepEqual(std1.questions.map((question) => question.questionKey), ['q1', 'q2']);
    assert.equal(std1.questions[0].isCorrect, true);
    assert.equal(std1.questions[1].isCorrect, false);
    assert.equal(std1.questions[1].chosenOption, '1/4');

    const std2 = result.rows.find((row) => row.standardId === 'std-2');
    assert.equal(std2.percent, 100);

    assert.deepEqual(result.sources, [{
        sourceType: 'google_form',
        sourceId: 'form-1',
        title: 'Fractions Form quiz',
        date: new Date('2026-11-10T09:00:00.000Z')
    }]);
});

test('an ungraded answer never becomes a zero and an untagged question is ignored', async () => {
    const { models } = build({
        tags: [{ assignment: 'form-1', questionId: 'q1', standard: 'std-1' }],
        submissions: [submission([
            { questionId: 'q1', score: null, values: ['3/4'] },
            { questionId: 'q2', score: 2, values: ['1/2'] }
        ])]
    });
    const source = createGoogleFormEvidenceSource({ models });

    const result = await source.collect(scope);

    assert.deepEqual(result.rows, []);
    assert.deepEqual(result.sources, []);
});

test('a question without points is skipped rather than counted', async () => {
    const { models } = build({
        assignments: [formAssignment({
            metadata: { googleForm: { questions: [{ questionId: 'q1', title: 'Add', points: 0 }] } }
        })],
        tags: [{ assignment: 'form-1', questionId: 'q1', standard: 'std-1' }],
        submissions: [submission([{ questionId: 'q1', score: 1, correct: true }])]
    });
    const source = createGoogleFormEvidenceSource({ models });

    const result = await source.collect(scope);

    assert.deepEqual(result.rows, []);
});

test('without tagged questions nothing is read from submissions', async () => {
    const { calls, models } = build({ tags: [] });
    const source = createGoogleFormEvidenceSource({ models });

    const result = await source.collect(scope);

    assert.deepEqual(result.rows, []);
    assert.deepEqual(result.sources, []);
    assert.equal(calls.submissionQuery, undefined);
});

test('tags for standards outside the unit are ignored', async () => {
    const { models } = build({
        tags: [{ assignment: 'form-1', questionId: 'q1', standard: 'std-9' }],
        submissions: [submission([{ questionId: 'q1', score: 2, correct: true }])]
    });
    const source = createGoogleFormEvidenceSource({ models });

    const result = await source.collect(scope);

    assert.deepEqual(result.rows, []);
});

test('an empty scope short-circuits without querying', async () => {
    const { calls, models } = build();
    const source = createGoogleFormEvidenceSource({ models });

    const result = await source.collect({ ...scope, studentIds: [] });

    assert.deepEqual(result.rows, []);
    assert.equal(calls.assignmentQuery, undefined);
});
