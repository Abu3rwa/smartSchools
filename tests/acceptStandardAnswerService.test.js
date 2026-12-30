import test from 'node:test';
import assert from 'node:assert/strict';

import { createAcceptStandardAnswerService } from '../services/curriculumLoop/acceptStandardAnswerService.js';

const SCHOOL = '65f000000000000000000001';
const CLASS = '65f000000000000000000002';
const SUBJECT = '65f000000000000000000003';
const STANDARD = '65f000000000000000000004';
const OTHER_STANDARD = '65f000000000000000000005';
const GENERAL_STANDARD = '65f000000000000000000006';
const ASSIGNMENT = '65f000000000000000000007';
const QUESTION = '65f000000000000000000008';
const QUESTION_OTHER = '65f000000000000000000009';
const S1 = '65f000000000000000000011';
const S2 = '65f000000000000000000012';
const S3 = '65f000000000000000000013';
const S4 = '65f000000000000000000014';
const S5 = '65f000000000000000000015';
const TEACHER = '65f0000000000000000000aa';

const req = { schoolId: SCHOOL, user: { _id: TEACHER, role: 'teacher' } };
const scope = { classId: CLASS, subjectId: SUBJECT, academicYear: '2026-2027' };
const QUESTION_TEXT = 'She ___ London twice. (visit)';

const leanQuery = (value) => ({
    select() {
        return { lean: async () => value };
    }
});

const makeAttempt = (overrides = {}) => ({
    _id: `attempt-${overrides.student || Math.random()}`,
    assignment: ASSIGNMENT,
    student: S1,
    standard: GENERAL_STANDARD,
    questionId: QUESTION,
    questionText: QUESTION_TEXT,
    studentAnswer: 'has visited',
    isCorrect: false,
    status: 'answered',
    teacherOverride: { isCorrect: null },
    saved: 0,
    async save() {
        this.saved += 1;
        return this;
    },
    ...overrides
});

const makeService = ({
    attempts = [],
    assignments = [{
        _id: ASSIGNMENT,
        standard: GENERAL_STANDARD,
        generalTest: true,
        class: CLASS,
        subject: SUBJECT,
        academicYear: '2026-2027'
    }],
    pools = [{
        assignment: ASSIGNMENT,
        questions: [
            { _id: QUESTION, standard: STANDARD, questionText: QUESTION_TEXT },
            { _id: QUESTION_OTHER, standard: OTHER_STANDARD, questionText: 'Another question' }
        ]
    }],
    standardFound = true,
    ...overrides
} = {}) => {
    const calls = {
        access: [],
        refresh: [],
        mastery: [],
        settled: [],
        attemptQuery: null
    };
    const service = createAcceptStandardAnswerService({
        settle: async (payload) => { calls.settled.push(payload); },
        models: {
            Standard: {
                findOne: () => leanQuery(standardFound ? { _id: STANDARD } : null),
                find: () => leanQuery([
                    { _id: STANDARD, category: 'reading' },
                    { _id: OTHER_STANDARD, category: 'reading' },
                    { _id: GENERAL_STANDARD, category: 'general_assessment' }
                ])
            },
            StandardAssignment: {
                find: () => leanQuery(assignments)
            },
            StandardQuestionPool: {
                find: () => leanQuery(pools)
            },
            PracticeAttempt: {
                find: (query) => {
                    calls.attemptQuery = query;
                    return { select: async () => attempts };
                }
            }
        },
        assertAccess: async (payload) => { calls.access.push(payload); },
        refreshTotals: async (payload) => { calls.refresh.push(payload); },
        recalcMastery: async (studentId, standardId, schoolId) => {
            calls.mastery.push({ studentId, standardId, schoolId });
        },
        now: () => new Date('2026-12-15T09:00:00.000Z'),
        ...overrides
    });
    return { service, calls };
};

test('accepting an answer marks matching wrong attempts and recalculates totals and mastery', async () => {
    const attempts = [
        makeAttempt({ student: S1, studentAnswer: 'has visited' }),
        makeAttempt({ student: S2, studentAnswer: '  has visited  ' }),
        makeAttempt({ student: S3, studentAnswer: 'visited' }),
        makeAttempt({ student: S4, studentAnswer: 'has visited', isCorrect: true }),
        makeAttempt({ student: S5, questionId: QUESTION_OTHER, studentAnswer: 'has visited' })
    ];
    const { service, calls } = makeService({ attempts });

    const result = await service.acceptAnswer({
        req,
        ...scope,
        standardId: STANDARD,
        questionKey: QUESTION,
        questionText: QUESTION_TEXT,
        answer: 'has visited',
        reason: 'Accepted for review'
    });

    assert.equal(result.updated, 2);
    assert.deepEqual(result.studentIds.sort(), [S1, S2].sort());
    assert.equal(calls.access.length, 1);
    assert.equal(calls.access[0].classId, CLASS);
    assert.equal(calls.access[0].subjectId, SUBJECT);

    assert.equal(attempts[0].saved, 1);
    assert.equal(attempts[0].teacherOverride.isCorrect, true);
    assert.equal(attempts[0].teacherOverride.reason, 'Accepted for review');
    assert.equal(attempts[0].teacherOverride.overriddenBy, TEACHER);
    assert.equal(attempts[0].teacherOverride.overriddenAt.toISOString(), '2026-12-15T09:00:00.000Z');
    assert.equal(attempts[1].saved, 1);
    assert.equal(attempts[2].saved, 0);
    assert.equal(attempts[3].saved, 0);
    assert.equal(attempts[4].saved, 0);

    assert.equal(calls.refresh.length, 2);
    assert.ok(calls.refresh.every((call) => call.schoolId === SCHOOL));
    assert.deepEqual(calls.mastery.map((call) => call.studentId).sort(), [S1, S2].sort());
    assert.equal(calls.mastery[0].standardId, STANDARD);
    assert.equal(calls.mastery[0].schoolId, SCHOOL);

    const or = calls.attemptQuery.$or;
    assert.ok(or.some((clause) => clause.questionId === QUESTION));
    assert.ok(or.some((clause) => clause.questionText?.$in?.includes(QUESTION_TEXT)));
    assert.equal(calls.attemptQuery.school, SCHOOL);
});

test('a pending-review rubric attempt is settled when its answer is accepted', async () => {
    const attempt = makeAttempt({
        student: S1,
        studentAnswer: 'has visited',
        isCorrect: null,
        status: 'pending_review',
        gradingMode: 'rubric',
        score: 0,
        rubricReview: { approvedScore: null, approvedFeedback: '', error: 'unclear' }
    });
    const { service } = makeService({ attempts: [attempt] });

    const result = await service.acceptAnswer({
        req,
        ...scope,
        standardId: STANDARD,
        questionKey: QUESTION,
        questionText: QUESTION_TEXT,
        answer: 'has visited'
    });

    assert.equal(result.updated, 1);
    assert.equal(attempt.status, 'answered');
    assert.equal(attempt.isCorrect, true);
    assert.equal(attempt.score, 1);
    assert.equal(attempt.rubricReview.approvedScore, 1);
    assert.equal(attempt.rubricReview.error, '');
    assert.equal(attempt.rubricReview.reviewedBy, TEACHER);
    assert.equal(attempt.teacherOverride.isCorrect, true);
});

test('a text-keyed practice question matches attempts by question text and attempt standard', async () => {
    const attempts = [
        makeAttempt({
            student: S1,
            standard: STANDARD,
            questionId: null,
            studentAnswer: 'has visited',
            isCorrect: false
        }),
        makeAttempt({
            student: S2,
            standard: STANDARD,
            questionId: null,
            studentAnswer: 'visited',
            isCorrect: false
        })
    ];
    const { service, calls } = makeService({
        attempts,
        assignments: [{
            _id: ASSIGNMENT,
            standard: STANDARD,
            class: CLASS,
            subject: SUBJECT,
            academicYear: '2026-2027',
            practiceConfig: { sessionType: 'practice' }
        }],
        pools: []
    });

    const result = await service.acceptAnswer({
        req,
        ...scope,
        standardId: STANDARD,
        questionKey: `text:${QUESTION_TEXT}`,
        questionText: QUESTION_TEXT,
        answer: 'has visited'
    });

    assert.equal(result.updated, 1);
    assert.equal(attempts[0].saved, 1);
    assert.equal(attempts[1].saved, 0);
    const or = calls.attemptQuery.$or;
    assert.equal(or.length, 1);
    assert.ok(or[0].questionText.$in.includes(QUESTION_TEXT));
});

test('access, academic year, and standard scope are enforced before writes', async () => {
    let attemptFindRan = false;
    const denied = makeService({
        assertAccess: async () => {
            const error = new Error('Forbidden');
            error.statusCode = 403;
            throw error;
        },
        models: {
            Standard: { findOne: () => { throw new Error('should not run'); } },
            StandardAssignment: { find: () => { throw new Error('should not run'); } },
            StandardQuestionPool: { find: () => { throw new Error('should not run'); } },
            PracticeAttempt: {
                find: () => {
                    attemptFindRan = true;
                    return { select: async () => [] };
                }
            }
        }
    });
    await assert.rejects(
        () => denied.service.acceptAnswer({
            req,
            ...scope,
            standardId: STANDARD,
            questionKey: QUESTION,
            answer: 'has visited'
        }),
        (error) => error.statusCode === 403
    );
    assert.equal(attemptFindRan, false);

    const missingYear = makeService();
    await assert.rejects(
        () => missingYear.service.acceptAnswer({
            req,
            classId: CLASS,
            subjectId: SUBJECT,
            standardId: STANDARD,
            questionKey: QUESTION,
            answer: 'has visited'
        }),
        (error) => error.statusCode === 400 && error.code === 'ANSWER_OVERRIDE_SCOPE_REQUIRED'
    );

    const missingStandard = makeService({ standardFound: false });
    await assert.rejects(
        () => missingStandard.service.acceptAnswer({
            req,
            ...scope,
            standardId: STANDARD,
            questionKey: QUESTION,
            answer: 'has visited'
        }),
        (error) => error.statusCode === 404 && error.code === 'STANDARD_NOT_FOUND'
    );
});

test('a text answer across a standards test matches by question text and resolves its standard', async () => {
    const attempts = [
        makeAttempt({
            student: S1,
            standard: STANDARD,
            questionId: null,
            questionText: QUESTION_TEXT,
            studentAnswer: 'have visited',
            isCorrect: false
        })
    ];
    const { service } = makeService({
        attempts,
        assignments: [{
            _id: ASSIGNMENT,
            standard: STANDARD,
            class: CLASS,
            subject: SUBJECT,
            academicYear: '2026-2027',
            practiceConfig: { sessionType: 'assessment' }
        }],
        pools: []
    });

    const result = await service.acceptAnswer({
        req,
        ...scope,
        standardId: STANDARD,
        questionKey: QUESTION_TEXT,
        questionText: QUESTION_TEXT,
        answer: 'have visited'
    });

    assert.equal(result.updated, 1);
    assert.equal(attempts[0].teacherOverride.isCorrect, true);
});
