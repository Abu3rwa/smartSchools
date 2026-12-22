import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';

import Grade from '../models/Grade.js';
import Class from '../models/Class.js';
import Student from '../models/Student.js';
import GradebookColumn from '../models/GradebookColumn.js';
import GradebookConfig from '../models/GradebookConfig.js';
import {
    batchSaveGrades,
    getStudentGradeReport,
    getOverallAverage
} from '../controllers/gradebookController.js';
import { stubNoMovedOnStudents } from './fixtures/yearStubs.js';

const id = () => new mongoose.Types.ObjectId().toString();

const SCHOOL = id();
const TEACHER = id();
const OWN_CLASS = id();
const OTHER_CLASS = id();
const SUBJECT = id();
const STUDENT_IN_CLASS = id();
const STUDENT_ELSEWHERE = id();

// Runs an asyncHandler-wrapped controller and resolves with the response.
const run = (handler, req) => new Promise((resolve, reject) => {
    const res = {
        statusCode: 200,
        status(code) { this.statusCode = code; return this; },
        json(body) { this.body = body; resolve(this); return this; }
    };
    handler(req, res, (err) => (err ? reject(err) : resolve(res)));
});

const teacherReq = (body) => ({
    user: { _id: id(), role: 'teacher', roles: ['teacher'] },
    teacherProfile: { _id: TEACHER },
    schoolId: SCHOOL,
    school: { _id: SCHOOL, currentAcademicYear: '2026-2027' },
    body,
    query: {},
    params: {}
});

const query = (value) => ({
    select() { return this; },
    populate() { return this; },
    lean: async () => value,
    distinct: async () => value,
    then: (resolve) => resolve(value)
});

const stubClasses = (t) => {
    t.mock.method(Class, 'findById', async (classId) => {
        if (String(classId) === OWN_CLASS) {
            return { _id: OWN_CLASS, classTeacher: id(), subjects: [{ subject: SUBJECT, teacher: TEACHER }] };
        }
        if (String(classId) === OTHER_CLASS) {
            return { _id: OTHER_CLASS, classTeacher: id(), subjects: [{ subject: SUBJECT, teacher: id() }] };
        }
        return null;
    });
};

const stubGradeWrites = (t, existingGrades = []) => {
    const bulkWrite = t.mock.method(Grade, 'bulkWrite', async (ops) => ({ upsertedCount: ops.length, modifiedCount: 0, deletedCount: 0 }));
    t.mock.method(Grade, 'find', (filter) => {
        if (filter?._id) return query(existingGrades);
        return query([]);
    });
    t.mock.method(GradebookColumn, 'find', () => query([]));
    t.mock.method(GradebookConfig, 'findOne', () => ({ sort() { return this; }, lean: async () => null }));
    stubNoMovedOnStudents(t);
    t.mock.method(Student, 'find', (filter) => {
        const wanted = (filter?._id?.$in || []).map(String);
        const inClass = String(filter?.currentClass) === OWN_CLASS
            ? wanted.filter((studentId) => studentId === STUDENT_IN_CLASS)
            : [];
        return query(inClass);
    });
    return bulkWrite;
};

test('a teacher cannot save grades for a class they do not teach', async (t) => {
    stubClasses(t);
    const bulkWrite = stubGradeWrites(t);

    const res = await run(batchSaveGrades, teacherReq({
        classId: OTHER_CLASS,
        subject: SUBJECT,
        entries: [{ studentId: STUDENT_IN_CLASS, columnId: id(), marks: 5 }]
    }));

    assert.equal(res.statusCode, 403);
    assert.equal(bulkWrite.mock.callCount(), 0);
});

test('a class or subject inside an entry cannot widen the request', async (t) => {
    stubClasses(t);
    const bulkWrite = stubGradeWrites(t);

    const res = await run(batchSaveGrades, teacherReq({
        classId: OWN_CLASS,
        subject: SUBJECT,
        entries: [
            { studentId: STUDENT_IN_CLASS, columnId: id(), marks: 5 },
            { studentId: STUDENT_IN_CLASS, columnId: id(), marks: 5, class: OTHER_CLASS }
        ]
    }));

    assert.equal(res.statusCode, 403);
    assert.equal(bulkWrite.mock.callCount(), 0);
});

test('a teacher cannot change an existing grade from another class by its id', async (t) => {
    stubClasses(t);
    const gradeId = id();
    const bulkWrite = stubGradeWrites(t, [{ _id: gradeId, class: OTHER_CLASS, subject: SUBJECT, marks: 4, maxMarks: 10 }]);

    const res = await run(batchSaveGrades, teacherReq({
        classId: OWN_CLASS,
        subject: SUBJECT,
        entries: [{ _id: gradeId, studentId: STUDENT_IN_CLASS, columnId: id(), marks: 9 }]
    }));

    assert.equal(res.statusCode, 403);
    assert.equal(bulkWrite.mock.callCount(), 0);
});

test('a teacher cannot write a grade for a student outside the class', async (t) => {
    stubClasses(t);
    const bulkWrite = stubGradeWrites(t);

    const res = await run(batchSaveGrades, teacherReq({
        classId: OWN_CLASS,
        subject: SUBJECT,
        entries: [{ studentId: STUDENT_ELSEWHERE, columnId: id(), marks: 5 }]
    }));

    assert.equal(res.statusCode, 403);
    assert.equal(bulkWrite.mock.callCount(), 0);
});

test('a teacher can still save grades for their own class and subject', async (t) => {
    stubClasses(t);
    const bulkWrite = stubGradeWrites(t);

    const res = await run(batchSaveGrades, teacherReq({
        classId: OWN_CLASS,
        subject: SUBJECT,
        entries: [{ studentId: STUDENT_IN_CLASS, columnId: id(), marks: 5 }]
    }));

    assert.equal(res.statusCode, 200);
    assert.equal(bulkWrite.mock.callCount(), 1);
});

const familyReq = (role, studentId, extra = {}) => ({
    user: { _id: id(), role, roles: [role], email: 'family@example.com' },
    schoolId: SCHOOL,
    school: { _id: SCHOOL, currentAcademicYear: '2026-2027' },
    params: { studentId },
    query: {},
    ...extra
});

test('a student cannot read another student\'s grade report', async (t) => {
    t.mock.method(Student, 'exists', async () => null);

    const res = await run(getStudentGradeReport, familyReq('student', STUDENT_ELSEWHERE));

    assert.equal(res.statusCode, 403);
});

test('a parent cannot read the averages of a child who is not linked to them', async (t) => {
    t.mock.method(Student, 'findOne', () => query(null));

    const res = await run(getOverallAverage, familyReq('parent', STUDENT_ELSEWHERE));

    assert.equal(res.statusCode, 403);
});
