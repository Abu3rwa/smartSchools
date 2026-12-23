import assert from 'node:assert/strict';
import test from 'node:test';

import { createStandardsPracticeEvidenceSource } from '../services/curriculumLoop/evidence/standardsPracticeEvidenceSource.js';
import { currentStatusFor, reportedLevelFor } from '../services/curriculumLoop/decisions/standardLevelPolicy.js';

const chain = (value) => {
    const wrapper = {
        select: () => wrapper,
        sort: () => wrapper,
        lean: async () => value
    };
    return wrapper;
};

const build = ({ assignments = [], standards = [], attempts = [] } = {}) => {
    const calls = {};
    return {
        calls,
        models: {
            StandardAssignment: {
                find: (query) => {
                    calls.assignmentQuery = query;
                    return chain(assignments);
                }
            },
            Standard: {
                find: (query) => {
                    calls.standardQuery = query;
                    return chain(standards);
                }
            },
            PracticeAttempt: {
                find: (query) => {
                    calls.attemptQuery = query;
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
    standardIds: ['std-1', 'std-2'],
    studentIds: ['stu-1']
};

const practiceAssignment = (overrides = {}) => ({
    _id: 'pa-1',
    standard: 'std-1',
    title: 'Fractions practice',
    assignedDate: '2026-11-05T00:00:00.000Z',
    createdAt: '2026-11-04T00:00:00.000Z',
    gradebookCategory: null,
    generalTest: false,
    practiceConfig: { sessionType: 'practice' },
    ...overrides
});

const attempt = (overrides = {}) => ({
    assignment: 'pa-1',
    student: 'stu-1',
    standard: 'std-1',
    questionId: null,
    questionText: 'Q1',
    studentAnswer: 'A',
    isCorrect: true,
    teacherOverride: null,
    attemptNumber: 1,
    answeredAt: '2026-11-06T09:00:00.000Z',
    createdAt: '2026-11-05T09:00:00.000Z',
    status: 'answered',
    ...overrides
});

test('one question-precision row per student, standard and practice assignment', async () => {
    const { calls, models } = build({
        assignments: [practiceAssignment()],
        standards: [{ _id: 'std-1', category: 'other' }],
        attempts: [
            attempt({ questionText: 'Q1', isCorrect: true }),
            attempt({ questionText: 'Q2', isCorrect: false }),
            attempt({ questionText: 'Q3', isCorrect: true })
        ]
    });
    const source = createStandardsPracticeEvidenceSource({ models });

    const result = await source.collect(scope);

    assert.deepEqual(calls.assignmentQuery, {
        school: 'school-1',
        class: 'class-1',
        subject: 'subject-1',
        academicYear: '2026-2027'
    });
    assert.deepEqual(calls.attemptQuery.status.$in, ['answered', 'pending_review']);

    assert.equal(result.rows.length, 1);
    const [row] = result.rows;
    assert.equal(row.sourceType, 'standards_practice');
    assert.equal(row.sourceId, 'pa-1');
    assert.equal(row.sourceTitle, 'Fractions practice');
    assert.equal(row.standardId, 'std-1');
    assert.equal(row.earned, 2);
    assert.equal(row.possible, 3);
    assert.equal(row.percent, 66.67);
    assert.equal(row.precision, 'question');
    assert.equal(row.scoredPoints, 3);
    assert.deepEqual(row.questions.map((question) => question.questionKey), ['text:Q1', 'text:Q2', 'text:Q3']);

    assert.deepEqual(result.sources, [{
        sourceType: 'standards_practice',
        sourceId: 'pa-1',
        title: 'Fractions practice',
        workType: 'practice',
        date: '2026-11-05T00:00:00.000Z'
    }]);
});

test('the first graded attempt per question counts and a teacher override wins', async () => {
    const { models } = build({
        assignments: [practiceAssignment()],
        standards: [{ _id: 'std-1', category: 'other' }],
        attempts: [
            // Same question, same time: the lower attempt number is the first attempt.
            attempt({ questionId: 'q1', isCorrect: false, attemptNumber: 1 }),
            attempt({ questionId: 'q1', isCorrect: true, attemptNumber: 2 }),
            // A teacher override on the first attempt wins over the verdict.
            attempt({ questionId: 'q2', isCorrect: false, teacherOverride: { isCorrect: true } }),
            // A pending review attempt has no verdict; the first graded one counts.
            attempt({ questionId: 'q3', isCorrect: null, status: 'pending_review', answeredAt: '2026-11-06T08:00:00.000Z' }),
            attempt({ questionId: 'q3', isCorrect: true, answeredAt: '2026-11-06T10:00:00.000Z' })
        ]
    });
    const source = createStandardsPracticeEvidenceSource({ models });

    const result = await source.collect(scope);

    assert.equal(result.rows.length, 1);
    const [row] = result.rows;
    assert.equal(row.possible, 3);
    assert.equal(row.earned, 2);
    assert.deepEqual(
        row.questions.map((question) => [question.questionKey, question.isCorrect]),
        [['q1', false], ['q2', true], ['q3', true]]
    );
});

test('a pending review attempt with no verdict is skipped', async () => {
    const { models } = build({
        assignments: [practiceAssignment()],
        standards: [{ _id: 'std-1', category: 'other' }],
        attempts: [
            attempt({ questionId: 'q1', isCorrect: null, status: 'pending_review' })
        ]
    });
    const source = createStandardsPracticeEvidenceSource({ models });

    const result = await source.collect(scope);

    assert.deepEqual(result.rows, []);
    assert.deepEqual(result.sources, []);
});

test('a homework practice follows the homework mode and can reach the year level', async () => {
    const { models } = build({
        assignments: [practiceAssignment({ practiceConfig: { sessionType: 'homework' } })],
        standards: [{ _id: 'std-1', category: 'other' }],
        attempts: [
            attempt({ questionId: 'q1', isCorrect: true }),
            attempt({ questionId: 'q2', isCorrect: true }),
            attempt({ questionId: 'q3', isCorrect: true })
        ]
    });
    const source = createStandardsPracticeEvidenceSource({ models });

    const result = await source.collect({
        ...scope,
        evidence: { assignmentTypes: { homework: 'year_level' } }
    });

    assert.equal(result.rows.length, 1);
    const [row] = result.rows;
    assert.equal(row.purpose, 'summative');
    assert.equal(row.teachingOnly, false);
    assert.equal(
        reportedLevelFor({ evidenceRows: [row], standard: { id: 'std-1', masteryThreshold: 80 } }).level,
        3
    );
});

test('a classwork practice follows the classwork mode', async () => {
    const classroom = () => practiceAssignment({ practiceConfig: { sessionType: 'classwork' } });
    const attempts = [
        attempt({ questionId: 'q1', isCorrect: true }),
        attempt({ questionId: 'q2', isCorrect: true })
    ];

    const teaching = build({
        assignments: [classroom()],
        standards: [{ _id: 'std-1', category: 'other' }],
        attempts
    });
    const teachingResult = await createStandardsPracticeEvidenceSource({ models: teaching.models })
        .collect({ ...scope, evidence: { assignmentTypes: { classwork: 'teaching_only' } } });
    assert.equal(teachingResult.rows.length, 1);
    assert.equal(teachingResult.rows[0].purpose, 'formative');
    assert.equal(teachingResult.rows[0].teachingOnly, true);

    const off = build({
        assignments: [classroom()],
        standards: [{ _id: 'std-1', category: 'other' }],
        attempts
    });
    const offResult = await createStandardsPracticeEvidenceSource({ models: off.models })
        .collect({ ...scope, evidence: { assignmentTypes: { classwork: 'off' } } });
    assert.deepEqual(offResult.rows, []);
    assert.equal(off.calls.attemptQuery, undefined);
});

test('a plain practice session is always teaching status only', async () => {
    const { models } = build({
        assignments: [practiceAssignment({ practiceConfig: { sessionType: 'practice' } })],
        standards: [{ _id: 'std-1', category: 'other' }],
        attempts: [
            attempt({ questionId: 'q1', isCorrect: true }),
            attempt({ questionId: 'q2', isCorrect: true }),
            attempt({ questionId: 'q3', isCorrect: true })
        ]
    });
    const source = createStandardsPracticeEvidenceSource({ models });

    const result = await source.collect({
        ...scope,
        // Even a year-level classwork setting never lifts a plain practice session.
        evidence: { assignmentTypes: { classwork: 'year_level', homework: 'year_level' } }
    });

    assert.equal(result.rows.length, 1);
    const [row] = result.rows;
    assert.equal(row.percent, 100);
    assert.equal(row.purpose, 'formative');
    assert.equal(row.teachingOnly, true);
    assert.equal(currentStatusFor({ evidenceRows: [row], standard: { id: 'std-1' } }).status, 'met');
    assert.equal(reportedLevelFor({ evidenceRows: [row], standard: { id: 'std-1' } }).level, null);
});

test('assessment items stay with the standards test source and are not double counted', async () => {
    const { calls, models } = build({
        assignments: [
            practiceAssignment({ practiceConfig: { sessionType: 'assessment' } }),
            practiceAssignment({ _id: 'pa-general', generalTest: true })
        ],
        standards: [{ _id: 'std-1', category: 'other' }],
        attempts: [attempt({ questionId: 'q1', isCorrect: true })]
    });
    const source = createStandardsPracticeEvidenceSource({ models });

    const result = await source.collect(scope);

    assert.deepEqual(result.rows, []);
    assert.deepEqual(result.sources, []);
    assert.equal(calls.attemptQuery, undefined);
});

test('an attempt on a standard outside the unit is ignored', async () => {
    const { models } = build({
        assignments: [practiceAssignment({ standard: 'std-9' })],
        standards: [{ _id: 'std-9', category: 'other' }],
        attempts: [
            attempt({ standard: 'std-9', questionId: 'q1', isCorrect: true }),
            // A legacy attempt with no tag falls back to the assignment's standard.
            attempt({ standard: null, questionId: 'q2', isCorrect: true })
        ]
    });
    const source = createStandardsPracticeEvidenceSource({ models });

    const result = await source.collect(scope);

    assert.deepEqual(result.rows, []);
    assert.deepEqual(result.sources, []);
});

test('a legacy attempt without a standard falls back to the assignment standard', async () => {
    const { models } = build({
        assignments: [practiceAssignment()],
        standards: [{ _id: 'std-1', category: 'other' }],
        attempts: [attempt({ standard: null, questionId: 'q1', isCorrect: true })]
    });
    const source = createStandardsPracticeEvidenceSource({ models });

    const result = await source.collect(scope);

    assert.equal(result.rows.length, 1);
    assert.equal(result.rows[0].standardId, 'std-1');
});

test('two practice assignments on the same standard stay two separate rows', async () => {
    const { models } = build({
        assignments: [
            practiceAssignment({ _id: 'pa-1', title: 'Practice one' }),
            practiceAssignment({ _id: 'pa-2', title: 'Practice two' })
        ],
        standards: [{ _id: 'std-1', category: 'other' }],
        attempts: [
            attempt({ assignment: 'pa-1', questionId: 'q1', isCorrect: true }),
            attempt({ assignment: 'pa-2', questionId: 'q2', isCorrect: false })
        ]
    });
    const source = createStandardsPracticeEvidenceSource({ models });

    const result = await source.collect(scope);

    assert.equal(result.rows.length, 2);
    const bySource = new Map(result.rows.map((row) => [row.sourceId, row]));
    assert.equal(bySource.get('pa-1').percent, 100);
    assert.equal(bySource.get('pa-2').percent, 0);
    assert.equal(result.sources.length, 2);
});

test('an empty scope short-circuits without querying', async () => {
    const { calls, models } = build();
    const source = createStandardsPracticeEvidenceSource({ models });

    const result = await source.collect({ ...scope, studentIds: [] });

    assert.deepEqual(result.rows, []);
    assert.deepEqual(result.sources, []);
    assert.equal(calls.assignmentQuery, undefined);
});
