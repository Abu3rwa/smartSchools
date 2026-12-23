import assert from 'node:assert/strict';
import test from 'node:test';

import { createInAppQuizEvidenceSource } from '../services/curriculumLoop/evidence/inAppQuizEvidenceSource.js';
import { currentStatusFor, reportedLevelFor } from '../services/curriculumLoop/decisions/standardLevelPolicy.js';

const chain = (value) => {
    const wrapper = {
        select: () => wrapper,
        sort: () => wrapper,
        lean: async () => value
    };
    return wrapper;
};

const build = ({ assignments = [], standards = [], pools = [], attempts = [] } = {}) => {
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
            StandardQuestionPool: {
                find: (query) => {
                    calls.poolQuery = query;
                    return chain(pools);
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

const generalTest = (overrides = {}) => ({
    _id: 'quiz-1',
    standard: 'std-main',
    title: 'Fractions quiz',
    assignedDate: '2026-11-05T00:00:00.000Z',
    createdAt: '2026-11-04T00:00:00.000Z',
    gradebookCategory: 'quiz',
    generalTest: true,
    ...overrides
});

const question = (id, standard, questionText = `Q ${id}`) => ({
    _id: id,
    standard,
    questionText
});

const pool = (questions, overrides = {}) => ({
    _id: 'pool-1',
    assignment: 'quiz-1',
    questions,
    ...overrides
});

const attempt = (overrides = {}) => ({
    assignment: 'quiz-1',
    student: 'stu-1',
    questionId: null,
    questionText: '',
    studentAnswer: 'A',
    isCorrect: true,
    teacherOverride: null,
    answeredAt: '2026-11-06T09:00:00.000Z',
    createdAt: '2026-11-05T09:00:00.000Z',
    status: 'answered',
    ...overrides
});

test('an approved partial short-answer score counts as earned points, and a waiting one is left out', async () => {
    const { models } = build({
        assignments: [generalTest()],
        standards: [{ _id: 'std-main', category: 'other' }],
        pools: [pool([question('q1', 'std-1'), question('q2', 'std-1'), question('q3', 'std-1')])],
        attempts: [
            attempt({ questionId: 'q1', isCorrect: true, gradingMode: 'exact_match' }),
            attempt({
                questionId: 'q2',
                isCorrect: false,
                questionType: 'short_answer',
                gradingMode: 'normalized_match',
                rubricReview: { approvedScore: 0.5, reviewedAt: '2026-11-07T09:00:00.000Z' }
            }),
            attempt({ questionId: 'q3', isCorrect: null, status: 'pending_review', questionType: 'short_answer' })
        ]
    });
    const source = createInAppQuizEvidenceSource({ models });

    const result = await source.collect(scope);

    const row = result.rows.find((entry) => entry.standardId === 'std-1');
    assert.equal(row.earned, 1.5);
    assert.equal(row.possible, 2);
    assert.equal(row.percent, 75);
});

test('tagged questions become one question-precision row per standard and quiz', async () => {
    const { calls, models } = build({
        assignments: [generalTest()],
        standards: [{ _id: 'std-main', category: 'other' }],
        pools: [pool([
            question('q1', 'std-1'),
            question('q2', 'std-1'),
            question('q3', 'std-2'),
            question('q4', null)
        ])],
        attempts: [
            attempt({ questionId: 'q1', isCorrect: true }),
            attempt({ questionId: 'q2', isCorrect: false }),
            attempt({ questionId: 'q3', isCorrect: true }),
            attempt({ questionId: 'q4', isCorrect: true })
        ]
    });
    const source = createInAppQuizEvidenceSource({ models });

    const result = await source.collect(scope);

    assert.deepEqual(calls.assignmentQuery, {
        school: 'school-1',
        class: 'class-1',
        subject: 'subject-1',
        academicYear: '2026-2027'
    });
    assert.equal(calls.attemptQuery.status.$in.length, 2);

    assert.equal(result.rows.length, 2);
    const std1 = result.rows.find((row) => row.standardId === 'std-1');
    assert.equal(std1.sourceType, 'in_app_quiz');
    assert.equal(std1.sourceId, 'quiz-1');
    assert.equal(std1.title, undefined);
    assert.equal(std1.earned, 1);
    assert.equal(std1.possible, 2);
    assert.equal(std1.percent, 50);
    assert.equal(std1.precision, 'question');
    assert.equal(std1.purpose, 'summative');
    assert.equal(std1.teachingOnly, false);
    assert.equal(std1.scoredPoints, 2);
    assert.deepEqual(std1.questions.map((q) => q.questionKey), ['q1', 'q2']);
    assert.equal(std1.questions[1].isCorrect, false);
    assert.equal(std1.questions[1].chosenOption, 'A');

    const std2 = result.rows.find((row) => row.standardId === 'std-2');
    assert.equal(std2.percent, 100);
    assert.equal(std2.possible, 1);

    assert.deepEqual(result.sources, [{
        sourceType: 'in_app_quiz',
        sourceId: 'quiz-1',
        title: 'Fractions quiz',
        workType: 'quiz',
        date: '2026-11-05T00:00:00.000Z'
    }]);
});

test('a quiz whose type is not used contributes nothing', async () => {
    const { calls, models } = build({
        assignments: [generalTest({ gradebookCategory: 'classwork' })],
        standards: [{ _id: 'std-main', category: 'other' }],
        pools: [pool([question('q1', 'std-1')])],
        attempts: [attempt({ questionId: 'q1', isCorrect: true })]
    });
    const source = createInAppQuizEvidenceSource({ models });

    const result = await source.collect({
        ...scope,
        evidence: { assignmentTypes: { classwork: 'off' } }
    });

    assert.deepEqual(result.rows, []);
    assert.deepEqual(result.sources, []);
    assert.equal(calls.poolQuery, undefined);
});

test('a classwork quiz in teaching mode makes a formative teaching-only row', async () => {
    const { models } = build({
        assignments: [generalTest({ gradebookCategory: 'classwork' })],
        standards: [{ _id: 'std-main', category: 'other' }],
        pools: [pool([question('q1', 'std-1')])],
        attempts: [attempt({ questionId: 'q1', isCorrect: true })]
    });
    const source = createInAppQuizEvidenceSource({ models });

    const result = await source.collect({
        ...scope,
        evidence: { assignmentTypes: { classwork: 'teaching_only' } }
    });

    assert.equal(result.rows.length, 1);
    assert.equal(result.rows[0].purpose, 'formative');
    assert.equal(result.rows[0].teachingOnly, true);
});

test('a quiz in year-level mode makes a summative row that can reach the reported level', async () => {
    const { models } = build({
        assignments: [generalTest({ gradebookCategory: 'quiz' })],
        standards: [{ _id: 'std-main', category: 'other' }],
        pools: [pool([
            question('q1', 'std-1'),
            question('q2', 'std-1'),
            question('q3', 'std-1')
        ])],
        attempts: [
            attempt({ questionId: 'q1', isCorrect: true }),
            attempt({ questionId: 'q2', isCorrect: true }),
            attempt({ questionId: 'q3', isCorrect: true })
        ]
    });
    const source = createInAppQuizEvidenceSource({ models });

    const result = await source.collect({
        ...scope,
        evidence: { assignmentTypes: { quiz: 'year_level' } }
    });

    assert.equal(result.rows.length, 1);
    const [row] = result.rows;
    assert.equal(row.purpose, 'summative');
    assert.equal(row.teachingOnly, false);
    assert.equal(row.percent, 100);
    assert.equal(row.scoredPoints, 3);

    const level = reportedLevelFor({ evidenceRows: [row], standard: { id: 'std-1', masteryThreshold: 80 } });
    assert.equal(level.level, 3);
});

test('a teaching-only row drives the current status but never the reported level', async () => {
    const { models } = build({
        assignments: [generalTest({ gradebookCategory: 'classwork' })],
        standards: [{ _id: 'std-main', category: 'other' }],
        pools: [pool([
            question('q1', 'std-1'),
            question('q2', 'std-1'),
            question('q3', 'std-1')
        ])],
        attempts: [
            attempt({ questionId: 'q1', isCorrect: true }),
            attempt({ questionId: 'q2', isCorrect: true }),
            attempt({ questionId: 'q3', isCorrect: true })
        ]
    });
    const source = createInAppQuizEvidenceSource({ models });

    const result = await source.collect({
        ...scope,
        evidence: { assignmentTypes: { classwork: 'teaching_only' } }
    });

    const [row] = result.rows;
    assert.equal(row.percent, 100);
    assert.equal(currentStatusFor({ evidenceRows: [row], standard: { id: 'std-1' } }).status, 'met');
    assert.equal(reportedLevelFor({ evidenceRows: [row], standard: { id: 'std-1' } }).level, null);
});

test('untagged questions and standards outside the unit are ignored', async () => {
    const { calls, models } = build({
        assignments: [generalTest()],
        standards: [{ _id: 'std-main', category: 'other' }],
        pools: [pool([question('q1', 'std-9'), question('q2', null)])],
        attempts: [
            attempt({ questionId: 'q1', isCorrect: true }),
            attempt({ questionId: 'q2', isCorrect: true })
        ]
    });
    const source = createInAppQuizEvidenceSource({ models });

    const result = await source.collect(scope);

    assert.deepEqual(result.rows, []);
    assert.deepEqual(result.sources, []);
    assert.equal(calls.attemptQuery, undefined);
});

test('an attempt without a saved question id falls back to its question text', async () => {
    const { models } = build({
        assignments: [generalTest()],
        standards: [{ _id: 'std-main', category: 'other' }],
        pools: [pool([question('q1', 'std-1', 'Add fractions')])],
        attempts: [attempt({ questionId: null, questionText: 'Add fractions', isCorrect: true })]
    });
    const source = createInAppQuizEvidenceSource({ models });

    const result = await source.collect(scope);

    assert.equal(result.rows.length, 1);
    assert.equal(result.rows[0].standardId, 'std-1');
    assert.equal(result.rows[0].percent, 100);
    assert.equal(result.rows[0].questions[0].questionKey, 'text:Add fractions');
});

test('a teacher override wins over the automatic verdict', async () => {
    const { models } = build({
        assignments: [generalTest()],
        standards: [{ _id: 'std-main', category: 'other' }],
        pools: [pool([question('q1', 'std-1')])],
        attempts: [attempt({ questionId: 'q1', isCorrect: false, teacherOverride: { isCorrect: true } })]
    });
    const source = createInAppQuizEvidenceSource({ models });

    const result = await source.collect(scope);

    assert.equal(result.rows.length, 1);
    assert.equal(result.rows[0].percent, 100);
    assert.equal(result.rows[0].questions[0].isCorrect, true);
});

test('an ungraded answer is never turned into a zero', async () => {
    const { models } = build({
        assignments: [generalTest()],
        standards: [{ _id: 'std-main', category: 'other' }],
        pools: [pool([question('q1', 'std-1')])],
        attempts: [attempt({ questionId: 'q1', isCorrect: null, teacherOverride: null })]
    });
    const source = createInAppQuizEvidenceSource({ models });

    const result = await source.collect(scope);

    assert.deepEqual(result.rows, []);
});

test('the latest answered attempt for a question wins', async () => {
    const { models } = build({
        assignments: [generalTest()],
        standards: [{ _id: 'std-main', category: 'other' }],
        pools: [pool([question('q1', 'std-1')])],
        attempts: [
            attempt({ questionId: 'q1', isCorrect: false, answeredAt: '2026-11-06T09:00:00.000Z' }),
            attempt({ questionId: 'q1', isCorrect: true, answeredAt: '2026-11-07T09:00:00.000Z' })
        ]
    });
    const source = createInAppQuizEvidenceSource({ models });

    const result = await source.collect(scope);

    assert.equal(result.rows.length, 1);
    assert.equal(result.rows[0].percent, 100);
    assert.equal(result.rows[0].questions.length, 1);
});

test('two quizzes on the same standard stay two separate rows', async () => {
    const { models } = build({
        assignments: [
            generalTest({ _id: 'quiz-1', title: 'Quiz one' }),
            generalTest({ _id: 'quiz-2', title: 'Quiz two' })
        ],
        standards: [{ _id: 'std-main', category: 'other' }],
        pools: [
            pool([question('q1', 'std-1')], { _id: 'pool-1', assignment: 'quiz-1' }),
            pool([question('q2', 'std-1')], { _id: 'pool-2', assignment: 'quiz-2' })
        ],
        attempts: [
            attempt({ assignment: 'quiz-1', questionId: 'q1', isCorrect: true }),
            attempt({ assignment: 'quiz-2', questionId: 'q2', isCorrect: false })
        ]
    });
    const source = createInAppQuizEvidenceSource({ models });

    const result = await source.collect(scope);

    assert.equal(result.rows.length, 2);
    const bySource = new Map(result.rows.map((row) => [row.sourceId, row]));
    assert.equal(bySource.get('quiz-1').percent, 100);
    assert.equal(bySource.get('quiz-2').percent, 0);
    assert.equal(result.sources.length, 2);
});

test('a standards test assignment is not read as an in-app quiz', async () => {
    const { calls, models } = build({
        assignments: [generalTest({ generalTest: false, practiceConfig: { sessionType: 'assessment' } })],
        standards: [{ _id: 'std-main', category: 'other' }],
        pools: [pool([question('q1', 'std-1')])],
        attempts: [attempt({ questionId: 'q1', isCorrect: true })]
    });
    const source = createInAppQuizEvidenceSource({ models });

    const result = await source.collect(scope);

    assert.deepEqual(result.rows, []);
    assert.equal(calls.poolQuery, undefined);
});

test('an empty student scope short-circuits without querying', async () => {
    const { calls, models } = build();
    const source = createInAppQuizEvidenceSource({ models });

    const result = await source.collect({ ...scope, studentIds: [] });

    assert.deepEqual(result.rows, []);
    assert.equal(calls.assignmentQuery, undefined);
});
