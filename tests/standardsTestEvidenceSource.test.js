import assert from 'node:assert/strict';
import test from 'node:test';

import { createStandardsTestEvidenceSource } from '../services/curriculumLoop/evidence/standardsTestEvidenceSource.js';

const chain = (value) => {
    const wrapper = {
        select: () => wrapper,
        sort: () => wrapper,
        lean: async () => value
    };
    return wrapper;
};

const buildModels = ({ assignments = [], standards = [], entries = [], attempts = [] } = {}) => {
    const queries = {};
    return {
        queries,
        models: {
            StandardAssignment: {
                find: (query) => {
                    queries.assignments = query;
                    return chain(assignments);
                }
            },
            Standard: {
                find: (query) => {
                    queries.standards = query;
                    return chain(standards);
                }
            },
            StandardsGradebookEntry: {
                find: (query) => {
                    queries.entries = query;
                    return chain(entries);
                }
            },
            PracticeAttempt: {
                find: (query) => {
                    queries.attempts = query;
                    return chain(attempts);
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
    standardIds: ['std-1', 'std-2', 'std-3'],
    studentIds: ['stu-1', 'stu-2']
};

test('collects one row per student per standards test and excludes hidden or practice assignments', async () => {
    const { models, queries } = buildModels({
        standards: [
            { _id: 'std-1', category: null },
            { _id: 'std-2', category: 'general_assessment' },
            { _id: 'std-3', category: null }
        ],
        assignments: [
            { _id: 'sa-1', standard: 'std-1', title: 'Fractions test', assignedDate: '2026-11-05', practiceConfig: { sessionType: 'assessment' } },
            { _id: 'sa-2', standard: 'std-2', title: 'General test', practiceConfig: { sessionType: 'assessment' } },
            { _id: 'sa-3', standard: 'std-3', title: 'Practice only', practiceConfig: { sessionType: 'practice' } }
        ],
        entries: [
            { assignment: 'sa-1', student: 'stu-1', standard: 'std-1', status: 'submitted', percentage: 80, score: 8, maxScore: 10, effectiveScore: 3.2, submittedAt: '2026-11-06T00:00:00.000Z' },
            { assignment: 'sa-1', student: 'stu-2', standard: 'std-1', status: 'released', percentage: 50, score: 5, maxScore: 10, effectiveScore: 2, releasedAt: '2026-11-07T00:00:00.000Z' },
            { assignment: 'sa-1', student: 'stu-9', standard: 'std-1', status: 'submitted', percentage: 100, score: 10, maxScore: 10 },
            { assignment: 'sa-2', student: 'stu-1', standard: 'std-2', status: 'submitted', percentage: 100, score: 10, maxScore: 10 }
        ],
        attempts: [
            { assignment: 'sa-1', student: 'stu-1', questionText: 'Q1', isCorrect: false, studentAnswer: 'A', answeredAt: '2026-11-06T01:00:00.000Z' },
            { assignment: 'sa-1', student: 'stu-1', questionText: 'Q1', isCorrect: true, studentAnswer: 'B', answeredAt: '2026-11-06T02:00:00.000Z' },
            { assignment: 'sa-1', student: 'stu-1', questionText: 'Q2', isCorrect: false, studentAnswer: 'C', teacherOverride: { isCorrect: true }, answeredAt: '2026-11-06T01:00:00.000Z' },
            { assignment: 'sa-1', student: 'stu-1', questionText: 'Q3', isCorrect: null, studentAnswer: 'D' }
        ]
    });
    const source = createStandardsTestEvidenceSource({ models });

    const result = await source.collect(scope);

    assert.equal(result.rows.length, 2);
    assert.equal(result.sources.length, 1);
    assert.equal(result.sources[0].sourceId, 'sa-1');

    const first = result.rows.find((row) => row.studentId === 'stu-1');
    assert.equal(first.standardId, 'std-1');
    assert.equal(first.percent, 80);
    assert.equal(first.scale4, 3.2);
    assert.equal(first.precision, 'question');
    assert.equal(first.sourceId, 'sa-1');
    assert.equal(first.purpose, 'summative');
    assert.equal(first.scoredPoints, 2);

    const questions = new Map(first.questions.map((question) => [question.questionKey, question]));
    assert.equal(questions.get('Q1').isCorrect, true);
    assert.equal(questions.get('Q1').chosenOption, 'B');
    assert.equal(questions.get('Q2').isCorrect, true);
    assert.equal(questions.has('Q3'), false);

    assert.deepEqual(queries.entries.status.$in, ['submitted', 'released']);
});

test('returns nothing when the unit has no standards or the roster is empty', async () => {
    const { models } = buildModels();
    const source = createStandardsTestEvidenceSource({ models });

    assert.deepEqual(await source.collect({ ...scope, standardIds: [] }), { rows: [], sources: [] });
    assert.deepEqual(await source.collect({ ...scope, studentIds: [] }), { rows: [], sources: [] });
});

test('a test with no submitted entries yields no rows', async () => {
    const { models } = buildModels({
        standards: [{ _id: 'std-1', category: null }],
        assignments: [{ _id: 'sa-1', standard: 'std-1', title: 'Fractions test', practiceConfig: { sessionType: 'assessment' } }],
        entries: []
    });
    const source = createStandardsTestEvidenceSource({ models });

    const result = await source.collect(scope);

    assert.deepEqual(result.rows, []);
    assert.deepEqual(result.sources, []);
});

test('evidence type modes never change a standards test', async () => {
    const { models } = buildModels({
        standards: [{ _id: 'std-1', category: null }],
        assignments: [{ _id: 'sa-1', standard: 'std-1', title: 'Fractions test', practiceConfig: { sessionType: 'assessment' } }],
        entries: [{
            assignment: 'sa-1',
            student: 'stu-1',
            standard: 'std-1',
            status: 'submitted',
            percentage: 80,
            score: 8,
            maxScore: 10,
            submittedAt: '2026-11-06T00:00:00.000Z'
        }]
    });
    const source = createStandardsTestEvidenceSource({ models });

    const result = await source.collect({
        ...scope,
        evidence: { assignmentTypes: { quiz: 'off', test: 'off', homework: 'off', classwork: 'off', project: 'off' } }
    });

    assert.equal(result.rows.length, 1);
    assert.equal(result.rows[0].purpose, 'summative');
});

test('the answer list reads the same attempts as the score: every answered attempt in the entry session', async () => {
    const answered = (questionText, isCorrect, answeredAt, extra = {}) => ({
        assignment: 'sa-1',
        student: 'stu-1',
        session: 'ses-1',
        status: 'answered',
        questionText,
        isCorrect,
        studentAnswer: 'A',
        answeredAt,
        ...extra
    });
    const { models } = buildModels({
        standards: [{ _id: 'std-1', category: null }],
        assignments: [{ _id: 'sa-1', standard: 'std-1', title: 'Commas test', practiceConfig: { sessionType: 'assessment' } }],
        entries: [{
            assignment: 'sa-1',
            student: 'stu-1',
            standard: 'std-1',
            session: 'ses-1',
            status: 'submitted',
            percentage: 75,
            score: 75,
            maxScore: 100,
            submittedAt: '2026-11-08T00:00:00.000Z'
        }],
        attempts: [
            answered('Add the comma.', true, '2026-11-08T01:00:00.000Z'),
            // The same pool question served twice: the score counts both.
            answered('Add the comma.', false, '2026-11-08T01:05:00.000Z'),
            answered('Which is a tag question?', true, '2026-11-08T01:10:00.000Z'),
            answered('Address the reader.', true, '2026-11-08T01:15:00.000Z'),
            answered('Not graded yet', null, '2026-11-08T01:20:00.000Z', { status: 'pending_review' }),
            answered('Old session', true, '2026-11-01T01:00:00.000Z', { session: 'ses-0' })
        ]
    });
    const source = createStandardsTestEvidenceSource({ models });

    const [row] = (await source.collect(scope)).rows;

    assert.equal(row.scoredPoints, 4);
    assert.equal(row.questions.filter((question) => question.isCorrect).length, 3);
    assert.deepEqual(
        row.questions.map((question) => question.questionKey),
        ['Add the comma.', 'Add the comma.', 'Which is a tag question?', 'Address the reader.']
    );
});
