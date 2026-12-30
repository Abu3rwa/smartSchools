import test from 'node:test';
import assert from 'node:assert/strict';

import { createTeacherCheckService } from '../services/curriculumLoop/teacherCheckService.js';

const SCHOOL = '65f000000000000000000001';
const CLASS = '65f000000000000000000002';
const SUBJECT = '65f000000000000000000003';
const STANDARD = '65f000000000000000000004';
const STUDENT = '65f000000000000000000005';

const req = {
    schoolId: SCHOOL,
    user: { _id: '65f0000000000000000000aa', role: 'teacher' }
};

const scope = {
    classId: CLASS,
    subjectId: SUBJECT,
    academicYear: '2026-2027',
    studentId: STUDENT,
    standardId: STANDARD
};

const makeService = (overrides = {}) => {
    const writes = [];
    const accessCalls = [];
    const settled = [];
    const service = createTeacherCheckService({
        settle: async (payload) => { settled.push(payload); },
        models: {
            Standard: {
                findOne: () => ({ select: () => ({ lean: async () => ({ _id: STANDARD }) }) })
            },
            StandardTeacherCheck: {
                findOneAndUpdate: async (filter, update) => {
                    writes.push({ filter, update });
                    return {
                        _id: 'check-1',
                        student: STUDENT,
                        standard: STANDARD,
                        updatedAt: new Date('2026-12-01T10:00:00.000Z'),
                        ...update.$set
                    };
                }
            }
        },
        loadRoster: async () => [{ _id: STUDENT, firstName: 'Amy' }],
        assertAccess: async (payload) => { accessCalls.push(payload); },
        ...overrides
    });
    return { service, writes, accessCalls, settled };
};

test('a check is upserted for the student, standard, class, subject, and year', async () => {
    const { service, writes, accessCalls, settled } = makeService();

    const result = await service.saveCheck({ req, ...scope, score: 3 });

    // The student's support is looked at once, for this student and standard.
    assert.deepEqual(settled.map((payload) => [payload.studentId, payload.standardId]), [[STUDENT, STANDARD]]);

    assert.equal(accessCalls[0].classId, CLASS);
    assert.equal(accessCalls[0].subjectId, SUBJECT);
    assert.deepEqual(writes[0].filter, {
        school: SCHOOL,
        class: CLASS,
        subject: SUBJECT,
        academicYear: '2026-2027',
        student: STUDENT,
        standard: STANDARD
    });
    assert.equal(writes[0].update.$set.score, 3);
    assert.equal(writes[0].update.$set.countsYear, false);
    assert.equal(writes[0].update.$set.createdBy, req.user._id);
    assert.equal(result.studentId, STUDENT);
    assert.equal(result.standardId, STANDARD);
    assert.equal(result.score, 3);
    assert.equal(result.countsYear, false);
});

test('countsYear is stored only when the teacher explicitly opts in', async () => {
    const { service, writes } = makeService();

    await service.saveCheck({ req, ...scope, score: 4, countsYear: true });
    assert.equal(writes[0].update.$set.countsYear, true);

    await service.saveCheck({ req, ...scope, score: 4, countsYear: 'yes' });
    assert.equal(writes[1].update.$set.countsYear, false);
});

test('a score outside 0–4 or a fractional score is rejected before the upsert', async () => {
    const { service, writes } = makeService();

    for (const score of [5, -1, 2.5, Number.NaN]) {
        await assert.rejects(
            () => service.saveCheck({ req, ...scope, score }),
            (error) => error.statusCode === 400 && error.code === 'TEACHER_CHECK_INVALID_SCORE'
        );
    }
    assert.equal(writes.length, 0);
});

test('a student outside the class and a standard outside the subject are rejected', async () => {
    const { service } = makeService();

    await assert.rejects(
        () => service.saveCheck({ req, ...scope, studentId: '65f000000000000000000099', score: 2 }),
        (error) => error.statusCode === 404 && error.code === 'STUDENT_NOT_IN_CLASS'
    );

    const outsideStandard = makeService({
        models: {
            Standard: { findOne: () => ({ select: () => ({ lean: async () => null }) }) },
            StandardTeacherCheck: { findOneAndUpdate: async () => { throw new Error('should not run'); } }
        }
    });
    await assert.rejects(
        () => outsideStandard.service.saveCheck({ req, ...scope, score: 2 }),
        (error) => error.statusCode === 404 && error.code === 'STANDARD_NOT_FOUND'
    );
});

test('an academic year is required before the upsert', async () => {
    const { service, writes } = makeService();

    await assert.rejects(
        () => service.saveCheck({
            req,
            classId: CLASS,
            subjectId: SUBJECT,
            studentId: STUDENT,
            standardId: STANDARD,
            score: 2
        }),
        (error) => error.statusCode === 400 && error.code === 'TEACHER_CHECK_SCOPE_REQUIRED'
    );
    assert.equal(writes.length, 0);
});

test('a denied access check stops the write', async () => {
    const { service, writes } = makeService({
        assertAccess: async () => {
            const error = new Error('Forbidden');
            error.statusCode = 403;
            throw error;
        }
    });

    await assert.rejects(
        () => service.saveCheck({ req, ...scope, score: 2 }),
        (error) => error.statusCode === 403
    );
    assert.equal(writes.length, 0);
});
