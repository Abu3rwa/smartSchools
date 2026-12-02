import assert from 'node:assert/strict';
import test from 'node:test';

import { createLiveLessonEvidenceSource } from '../services/curriculumLoop/evidence/liveLessonEvidenceSource.js';

const chain = (value) => {
    const wrapper = {
        select: () => wrapper,
        sort: () => wrapper,
        lean: async () => value
    };
    return wrapper;
};

const build = ({ students = [], sessions = [], responses = [], standards = [] } = {}) => {
    const calls = {};
    return {
        calls,
        models: {
            Student: {
                find: (query) => {
                    calls.studentQuery = query;
                    return chain(students);
                }
            },
            LiveSession: {
                find: (query) => {
                    calls.sessionQuery = query;
                    return chain(sessions);
                }
            },
            LiveResponse: {
                find: (query) => {
                    calls.responseQuery = query;
                    return chain(responses);
                }
            },
            Standard: {
                find: (query) => {
                    calls.standardQuery = query;
                    return chain(standards);
                }
            }
        }
    };
};

const range = {
    startDate: new Date('2026-08-01T00:00:00.000Z'),
    endDate: new Date('2027-07-31T23:59:59.999Z')
};

const scope = {
    schoolId: 'school-1',
    classId: 'class-1',
    subjectId: 'subject-1',
    academicYear: '2026-2027',
    standardIds: ['std-1', 'std-2'],
    studentIds: ['stu-1', 'stu-2'],
    academicYearDateRange: range
};

const roster = [
    { _id: 'stu-1', user: 'user-1' },
    { _id: 'stu-2', user: 'user-2' }
];

const session = (overrides = {}) => ({
    _id: 'sess-1',
    startedAt: '2026-11-10T09:00:00.000Z',
    endedAt: '2026-11-10T09:30:00.000Z',
    lessonSnapshot: {
        title: 'Fractions live',
        slides: [
            { _id: 'slide-1', type: 'question', question: { standardId: 'std-1' } },
            { _id: 'slide-2', type: 'question', question: { standardId: 'std-2' } },
            { _id: 'slide-3', type: 'content' }
        ]
    },
    ...overrides
});

const response = (overrides = {}) => ({
    sessionId: 'sess-1',
    studentId: 'user-1',
    slideId: 'slide-1',
    selectedOptionId: 'opt-a',
    text: '',
    isCorrect: true,
    score: 1,
    submittedAt: '2026-11-10T09:05:00.000Z',
    ...overrides
});

test('teaching_only (default) counts in current status and never the reported level', async () => {
    const { calls, models } = build({
        students: roster,
        sessions: [session()],
        responses: [
            response({ slideId: 'slide-1', isCorrect: true, score: 1 }),
            response({ slideId: 'slide-2', isCorrect: false, score: 0 }),
            response({ studentId: 'user-2', slideId: 'slide-2', isCorrect: true, score: 1 }),
            response({ slideId: 'slide-3', isCorrect: true, score: 1 })
        ]
    });
    const source = createLiveLessonEvidenceSource({ models });

    const result = await source.collect(scope);

    assert.deepEqual(calls.sessionQuery.classId, 'class-1');
    assert.equal(calls.sessionQuery.status, 'ended');
    assert.deepEqual(calls.sessionQuery.startedAt, { $gte: range.startDate, $lte: range.endDate });
    assert.deepEqual(calls.responseQuery.studentId.$in.sort(), ['user-1', 'user-2']);

    assert.equal(result.rows.length, 3);
    for (const row of result.rows) {
        assert.equal(row.sourceType, 'live_lesson');
        assert.equal(row.precision, 'question');
        assert.equal(row.purpose, 'formative');
        assert.equal(row.teachingOnly, true);
        assert.equal(row.studentId.startsWith('stu-'), true);
    }

    const stu1Std1 = result.rows.find((row) => row.studentId === 'stu-1' && row.standardId === 'std-1');
    assert.equal(stu1Std1.percent, 100);
    assert.equal(stu1Std1.questions[0].questionKey, 'slide-1');
    assert.equal(stu1Std1.questions[0].chosenOption, 'opt-a');

    const stu1Std2 = result.rows.find((row) => row.studentId === 'stu-1' && row.standardId === 'std-2');
    assert.equal(stu1Std2.percent, 0);

    const stu2Std2 = result.rows.find((row) => row.studentId === 'stu-2' && row.standardId === 'std-2');
    assert.equal(stu2Std2.percent, 100);

    assert.deepEqual(result.sources, [{
        sourceType: 'live_lesson',
        sourceId: 'sess-1',
        title: 'Fractions live',
        date: '2026-11-10T09:30:00.000Z'
    }]);
});

test('full weight makes live rows summative and not teaching-only', async () => {
    const { models } = build({
        students: roster,
        sessions: [session()],
        responses: [response({ slideId: 'slide-1', isCorrect: true, score: 1 })]
    });
    const source = createLiveLessonEvidenceSource({ models });

    const result = await source.collect({ ...scope, evidence: { liveLessons: 'full' } });

    assert.equal(result.rows.length, 1);
    assert.equal(result.rows[0].purpose, 'summative');
    assert.equal(result.rows[0].teachingOnly, false);
});

test('off collects nothing without touching the roster', async () => {
    const { calls, models } = build();
    const source = createLiveLessonEvidenceSource({ models });

    const result = await source.collect({ ...scope, evidence: { liveLessons: 'off' } });

    assert.deepEqual(result.rows, []);
    assert.deepEqual(result.sources, []);
    assert.equal(calls.studentQuery, undefined);
});

test('a teacher-graded partial answer scores its credit rather than a wrong', async () => {
    const { models } = build({
        students: roster,
        sessions: [session()],
        responses: [response({ slideId: 'slide-1', isCorrect: false, score: null, grade: { status: 'graded', marks: 1, maxMarks: 2 } })]
    });
    const source = createLiveLessonEvidenceSource({ models });

    const result = await source.collect(scope);

    assert.equal(result.rows.length, 1);
    assert.equal(result.rows[0].percent, 50);
    assert.equal(result.rows[0].questions[0].isCorrect, false);
});

test('an answer still waiting to be marked is left out', async () => {
    const { models } = build({
        students: roster,
        sessions: [session()],
        responses: [response({ slideId: 'slide-1', isCorrect: null, score: null })]
    });
    const source = createLiveLessonEvidenceSource({ models });

    const result = await source.collect(scope);

    assert.deepEqual(result.rows, []);
    assert.deepEqual(result.sources, []);
});

test('a question slide with no unit standard and a content slide are ignored', async () => {
    const { models } = build({
        students: roster,
        sessions: [session({
            lessonSnapshot: {
                title: 'Untagged live',
                slides: [
                    { _id: 'slide-1', type: 'question', question: { standardId: null } },
                    { _id: 'slide-2', type: 'content' }
                ]
            }
        })],
        responses: [
            response({ slideId: 'slide-1', isCorrect: true, score: 1 }),
            response({ slideId: 'slide-2', isCorrect: true, score: 1 })
        ]
    });
    const source = createLiveLessonEvidenceSource({ models });

    const result = await source.collect(scope);

    assert.deepEqual(result.rows, []);
    assert.deepEqual(result.sources, []);
});

test('a roster with no linked users collects nothing', async () => {
    const { calls, models } = build({
        students: [{ _id: 'stu-1', user: null }, { _id: 'stu-2', user: null }]
    });
    const source = createLiveLessonEvidenceSource({ models });

    const result = await source.collect(scope);

    assert.deepEqual(result.rows, []);
    assert.equal(calls.sessionQuery, undefined);
});

test('without an explicit range the academic year supplies the window', async () => {
    const { calls, models } = build({ students: roster });
    const source = createLiveLessonEvidenceSource({ models });

    await source.collect({ ...scope, academicYearDateRange: null });

    assert.ok(calls.sessionQuery.startedAt.$gte instanceof Date);
    assert.ok(calls.sessionQuery.startedAt.$lte instanceof Date);
});

test('an empty scope short-circuits without querying', async () => {
    const { calls, models } = build();
    const source = createLiveLessonEvidenceSource({ models });

    const result = await source.collect({ ...scope, standardIds: [] });

    assert.deepEqual(result.rows, []);
    assert.equal(calls.studentQuery, undefined);
});

test('a slide without a standardId is tagged from a Standard note', async () => {
    const { calls, models } = build({
        students: roster,
        sessions: [session({
            lessonSnapshot: {
                title: 'Fractions live',
                slides: [
                    {
                        _id: 'slide-1',
                        type: 'question',
                        question: { standardId: null },
                        speakerNotes: 'Explain the model.\nStandard: RL.5.2'
                    }
                ]
            }
        })],
        responses: [response({ slideId: 'slide-1', isCorrect: true, score: 1 })],
        standards: [{ _id: 'std-1', code: 'RL.5.2' }]
    });
    const source = createLiveLessonEvidenceSource({ models });

    const result = await source.collect(scope);

    assert.deepEqual(calls.standardQuery._id.$in.sort(), ['std-1', 'std-2']);
    assert.equal(calls.standardQuery.school, 'school-1');
    assert.equal(result.rows.length, 1);
    assert.equal(result.rows[0].standardId, 'std-1');
    assert.equal(result.rows[0].percent, 100);
});

test('a note code outside the unit is ignored', async () => {
    const { calls, models } = build({
        students: roster,
        sessions: [session({
            lessonSnapshot: {
                title: 'Fractions live',
                slides: [
                    {
                        _id: 'slide-1',
                        type: 'question',
                        question: { standardId: null },
                        speakerNotes: 'Standard: ZZ.9.9'
                    }
                ]
            }
        })],
        responses: [response({ slideId: 'slide-1', isCorrect: true, score: 1 })],
        standards: []
    });
    const source = createLiveLessonEvidenceSource({ models });

    const result = await source.collect(scope);

    assert.ok(calls.standardQuery, 'the unit standards are checked');
    assert.deepEqual(result.rows, []);
    assert.deepEqual(result.sources, []);
});

test('an explicit standardId wins and needs no code lookup', async () => {
    const { calls, models } = build({
        students: roster,
        sessions: [session({
            lessonSnapshot: {
                title: 'Fractions live',
                slides: [
                    {
                        _id: 'slide-1',
                        type: 'question',
                        question: { standardId: 'std-1' },
                        speakerNotes: 'Standard: RL.5.9'
                    }
                ]
            }
        })],
        responses: [response({ slideId: 'slide-1', isCorrect: true, score: 1 })]
    });
    const source = createLiveLessonEvidenceSource({ models });

    const result = await source.collect(scope);

    assert.equal(calls.standardQuery, undefined);
    assert.equal(result.rows.length, 1);
    assert.equal(result.rows[0].standardId, 'std-1');
});
