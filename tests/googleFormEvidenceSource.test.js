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
    assignmentTypeKey: 'google_form',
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
    submissions = [],
    gradings = []
} = {}) => {
    const calls = { gradingQueries: [] };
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
            },
            GoogleFormGrading: {
                find: (query) => {
                    calls.gradingQueries.push(query);
                    const rows = query?.status
                        ? gradings.filter((grading) => grading.status === query.status)
                        : gradings;
                    return chain(rows);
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

    assert.deepEqual(calls.assignmentQuery.$or, [
        { assignmentTypeKey: 'google_form' },
        { 'metadata.googleForm.formId': { $exists: true, $ne: '' } }
    ]);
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
    assert.equal(std1.purpose, 'summative');
    assert.equal(std1.teachingOnly, false);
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
        workType: 'quiz',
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

test('a form on a homework assignment counts for teaching status only by default', async () => {
    const assignments = [formAssignment({ assignmentTypeKey: 'homework' })];
    const submissions = [submission([{ questionId: 'q1', score: 2, correct: true }])];

    const byDefault = build({ assignments, submissions });
    const defaultResult = await createGoogleFormEvidenceSource({ models: byDefault.models }).collect(scope);
    assert.equal(defaultResult.rows.length, 1);
    assert.equal(defaultResult.rows[0].purpose, 'formative');
    assert.equal(defaultResult.rows[0].teachingOnly, true);

    const off = build({ assignments, submissions });
    const offResult = await createGoogleFormEvidenceSource({ models: off.models }).collect({
        ...scope,
        evidence: { assignmentTypes: { homework: 'off' } }
    });
    assert.deepEqual(offResult.rows, []);
    assert.equal(off.calls.tagQuery, undefined);
});

test('a form on a test-typed assignment counts at the year level by default', async () => {
    const { models } = build({
        assignments: [formAssignment({ assignmentTypeKey: 'test' })],
        submissions: [submission([{ questionId: 'q1', score: 2, correct: true }])]
    });
    const source = createGoogleFormEvidenceSource({ models });

    const result = await source.collect(scope);

    assert.equal(result.rows.length, 1);
    assert.equal(result.rows[0].standardId, 'std-1');
    assert.equal(result.rows[0].purpose, 'summative');
    assert.equal(result.rows[0].teachingOnly, false);
});

const singleQuestionAssignment = (question) => formAssignment({
    metadata: { googleForm: { questions: [question] } }
});

test('a wrong objective answer counts as zero evidence instead of no row', async () => {
    const assignments = [singleQuestionAssignment({ questionId: 'q1', title: 'One point', type: 'multiple_choice', points: 1 })];
    const tags = [{ assignment: 'form-1', questionId: 'q1', standard: 'std-1' }];
    const right = (student) => submission(
        [{ questionId: 'q1', score: 1, correct: true, values: ['A'] }],
        { student }
    );
    const submissions = [
        right('stu-1'),
        right('stu-2'),
        right('stu-3'),
        submission([{ questionId: 'q1', score: null, correct: false, values: ['B'] }], { student: 'stu-4' })
    ];
    const { models } = build({ assignments, tags, submissions });
    const source = createGoogleFormEvidenceSource({ models });

    const result = await source.collect({
        ...scope,
        studentIds: ['stu-1', 'stu-2', 'stu-3', 'stu-4']
    });

    assert.equal(result.rows.length, 4);
    const wrong = result.rows.find((row) => row.studentId === 'stu-4');
    assert.ok(wrong, 'the wrong answer must produce an evidence row');
    assert.equal(wrong.standardId, 'std-1');
    assert.equal(wrong.earned, 0);
    assert.equal(wrong.possible, 1);
    assert.equal(wrong.percent, 0);
    assert.equal(wrong.questions[0].isCorrect, false);

    for (const studentId of ['stu-1', 'stu-2', 'stu-3']) {
        const row = result.rows.find((entry) => entry.studentId === studentId);
        assert.equal(row.earned, 1);
        assert.equal(row.possible, 1);
        assert.equal(row.questions[0].isCorrect, true);
    }
});

test('an objective answer with no score and no correctness is not evidence', async () => {
    const assignments = [singleQuestionAssignment({ questionId: 'q1', title: 'One point', type: 'multiple_choice', points: 1 })];
    const tags = [{ assignment: 'form-1', questionId: 'q1', standard: 'std-1' }];
    const submissions = [submission([{ questionId: 'q1', score: null, correct: null, values: ['A'] }])];
    const { models } = build({ assignments, tags, submissions });
    const source = createGoogleFormEvidenceSource({ models });

    const result = await source.collect(scope);

    assert.deepEqual(result.rows, []);
});

test('an approved short answer counts its approved score and pass rule', async () => {
    const assignments = [singleQuestionAssignment({ questionId: 'q1', title: 'Explain', type: 'short_answer', points: 2 })];
    const tags = [{ assignment: 'form-1', questionId: 'q1', standard: 'std-1' }];
    const submissions = [submission([{ questionId: 'q1', score: null, correct: null, values: ['Because'] }])];

    const partial = build({
        assignments,
        tags,
        submissions,
        gradings: [{
            assignment: 'form-1',
            student: 'stu-1',
            status: 'approved',
            questions: [{ questionId: 'q1', maxPoints: 2, approvedScore: 1 }]
        }]
    });
    const partialResult = await createGoogleFormEvidenceSource({ models: partial.models }).collect(scope);
    assert.equal(partialResult.rows.length, 1);
    assert.equal(partialResult.rows[0].earned, 1);
    assert.equal(partialResult.rows[0].possible, 2);
    assert.equal(partialResult.rows[0].percent, 50);
    assert.equal(partialResult.rows[0].questions[0].isCorrect, false);

    const full = build({
        assignments,
        tags,
        submissions,
        gradings: [{
            assignment: 'form-1',
            student: 'stu-1',
            status: 'approved',
            questions: [{ questionId: 'q1', maxPoints: 2, approvedScore: 2 }]
        }]
    });
    const fullResult = await createGoogleFormEvidenceSource({ models: full.models }).collect(scope);
    assert.equal(fullResult.rows.length, 1);
    assert.equal(fullResult.rows[0].earned, 2);
    assert.equal(fullResult.rows[0].percent, 100);
    assert.equal(fullResult.rows[0].questions[0].isCorrect, true);
});

test('a short answer that is not approved is not evidence', async () => {
    const assignments = [singleQuestionAssignment({ questionId: 'q1', title: 'Explain', type: 'short_answer', points: 2 })];
    const tags = [{ assignment: 'form-1', questionId: 'q1', standard: 'std-1' }];
    const submissions = [submission([{ questionId: 'q1', score: null, correct: null, values: ['Because'] }])];

    for (const status of ['stale', 'suggested']) {
        const { models } = build({
            assignments,
            tags,
            submissions,
            gradings: [{
                assignment: 'form-1',
                student: 'stu-1',
                status,
                questions: [{ questionId: 'q1', maxPoints: 2, approvedScore: 2 }]
            }]
        });
        const result = await createGoogleFormEvidenceSource({ models }).collect(scope);
        assert.deepEqual(result.rows, [], `${status} must not count`);
    }
});

test('an approved score above the question points is capped', async () => {
    const assignments = [singleQuestionAssignment({ questionId: 'q1', title: 'Explain', type: 'short_answer', points: 2 })];
    const tags = [{ assignment: 'form-1', questionId: 'q1', standard: 'std-1' }];
    const submissions = [submission([{ questionId: 'q1', score: null, correct: null, values: ['Because'] }])];
    const { models } = build({
        assignments,
        tags,
        submissions,
        gradings: [{
            assignment: 'form-1',
            student: 'stu-1',
            status: 'approved',
            questions: [{ questionId: 'q1', maxPoints: 2, approvedScore: 3 }]
        }]
    });
    const result = await createGoogleFormEvidenceSource({ models }).collect(scope);

    assert.equal(result.rows.length, 1);
    assert.equal(result.rows[0].earned, 2);
    assert.equal(result.rows[0].possible, 2);
    assert.equal(result.rows[0].questions[0].isCorrect, true);
});

test('grading rows are read once with the approved filter', async () => {
    const assignments = [singleQuestionAssignment({ questionId: 'q1', title: 'Explain', type: 'short_answer', points: 2 })];
    const tags = [{ assignment: 'form-1', questionId: 'q1', standard: 'std-1' }];
    const submissions = [submission([{ questionId: 'q1', score: null, correct: null, values: ['Because'] }])];
    const { calls, models } = build({
        assignments,
        tags,
        submissions,
        gradings: [{
            assignment: 'form-1',
            student: 'stu-1',
            status: 'approved',
            questions: [{ questionId: 'q1', maxPoints: 2, approvedScore: 2 }]
        }]
    });

    await createGoogleFormEvidenceSource({ models }).collect(scope);

    assert.equal(calls.gradingQueries.length, 1);
    const query = calls.gradingQueries[0];
    assert.equal(query.school, 'school-1');
    assert.deepEqual(query.assignment, { $in: ['form-1'] });
    assert.deepEqual(query.student, { $in: ['stu-1'] });
    assert.equal(query.status, 'approved');
});
