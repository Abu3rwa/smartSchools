import assert from 'node:assert/strict';
import test from 'node:test';
import mongoose from 'mongoose';

import HomeworkHelpSession from '../models/HomeworkHelpSession.js';
import Class from '../models/Class.js';
import Student from '../models/Student.js';
import Teacher from '../models/Teacher.js';
import {
    getHomeworkForStaffSession,
    listHomeworkForStaff
} from '../services/homeworkHelperService.js';

const schoolId = new mongoose.Types.ObjectId();
const classA = new mongoose.Types.ObjectId();
const classB = new mongoose.Types.ObjectId();
const teacherId = new mongoose.Types.ObjectId();
const teacherUser = { _id: new mongoose.Types.ObjectId(), role: 'teacher' };
const adminUser = { _id: new mongoose.Types.ObjectId(), role: 'admin' };

const chain = (value) => {
    const query = {
        select: () => query,
        sort: () => query,
        limit: () => query,
        lean: async () => value
    };
    return query;
};

const student = (id, firstName, currentClass) => ({
    _id: id,
    firstName,
    lastName: 'Salem',
    currentClass,
    enrolledClasses: []
});

const studentA = student(new mongoose.Types.ObjectId(), 'Mariam', classA);
const studentB = student(new mongoose.Types.ObjectId(), 'Omar', classB);

const session = (overrides) => ({
    _id: new mongoose.Types.ObjectId(),
    school: schoolId,
    student: studentA._id,
    class: classA,
    subject: null,
    subjectGuess: 'math',
    grade: 5,
    language: 'en',
    source: null,
    problems: [{ index: 0, label: '1', text: '3/4 + 1/8 = ?', status: 'solved', maxTriesReached: false }],
    messages: [
        { role: 'student', problemIndex: 0, mode: 'guide', text: 'I tried 4/8', at: new Date() },
        { role: 'tutor', problemIndex: 0, mode: 'guide', text: 'Almost — check the denominator.', at: new Date() }
    ],
    creditsSpent: 3,
    status: 'closed',
    lastMessageAt: new Date('2026-11-28T10:00:00Z'),
    createdAt: new Date('2026-11-28T09:00:00Z'),
    safetyFlagCount: 0,
    purgedAt: null,
    ...overrides
});

const sessionA = session({});
const sessionB = session({
    student: studentB._id,
    class: classB,
    messages: [{ role: 'tutor', problemIndex: 0, mode: 'explain', text: 'Here are the steps.', safetyFlag: 'safeguarding', at: new Date() }],
    safetyFlagCount: 1
});

const withPlatformOn = async (run) => {
    const original = process.env.HOMEWORK_HELPER;
    process.env.HOMEWORK_HELPER = 'on';
    try {
        await run();
    } finally {
        if (original === undefined) delete process.env.HOMEWORK_HELPER;
        else process.env.HOMEWORK_HELPER = original;
    }
};

/** One teacher who leads class A only. */
const teacherWorld = (t) => {
    t.mock.method(Teacher, 'findOne', () => chain({ _id: teacherId }));
    t.mock.method(Class, 'find', (filter = {}) => {
        if (filter.$or) return chain([{ _id: classA, name: '5A' }]);
        return chain([{ _id: classA, name: '5A' }, { _id: classB, name: '5B' }]);
    });
    t.mock.method(Student, 'find', () => chain([studentA]));
    t.mock.method(HomeworkHelpSession, 'find', (filter) => chain(
        [sessionA, sessionB].filter((row) => filter.student.$in.map(String).includes(String(row.student)))
    ));
};

test('a teacher lists only sessions of students in their classes', async (t) => {
    await withPlatformOn(async () => {
        teacherWorld(t);
        const data = await listHomeworkForStaff({
            schoolId,
            user: teacherUser,
            isAdmin: false
        });
        assert.equal(data.students.length, 1);
        assert.equal(data.students[0].name, 'Mariam Salem');
        assert.deepEqual(data.sessions.map((row) => row.id), [String(sessionA._id)]);
        assert.equal(data.sessions[0].studentName, 'Mariam Salem');
        assert.equal(data.sessions[0].className, '5A');
        assert.deepEqual(data.sessions[0].modesUsed, ['guide']);
        assert.deepEqual(data.sessions[0].safetyFlags, []);
        assert.equal(data.sessions[0].solved, 1);
    });
});

test('a class outside the teacher classes is refused', async (t) => {
    await withPlatformOn(async () => {
        teacherWorld(t);
        await assert.rejects(
            () => listHomeworkForStaff({ schoolId, user: teacherUser, isAdmin: false, classId: classB }),
            (error) => error.statusCode === 403 && error.code === 'TUTOR_CLASS_OUT_OF_SCOPE'
        );
    });
});

test('an admin lists the whole school with modes and safety flags', async (t) => {
    await withPlatformOn(async () => {
        t.mock.method(Class, 'find', (filter = {}) => {
            if (filter._id?.$in) {
                return chain([{ _id: classA, name: '5A' }, { _id: classB, name: '5B' }]);
            }
            return chain([{ _id: classA, name: '5A' }, { _id: classB, name: '5B' }]);
        });
        t.mock.method(Student, 'find', () => chain([studentA, studentB]));
        t.mock.method(HomeworkHelpSession, 'find', (filter) => chain(
            [sessionA, sessionB].filter((row) => filter.student.$in.map(String).includes(String(row.student)))
        ));

        const data = await listHomeworkForStaff({ schoolId, user: adminUser, isAdmin: true });
        assert.equal(data.sessions.length, 2);
        const other = data.sessions.find((row) => row.id === String(sessionB._id));
        assert.equal(other.studentName, 'Omar Salem');
        assert.deepEqual(other.safetyFlags, ['safeguarding']);
        assert.equal(other.safetyFlagCount, 1);
        assert.deepEqual(other.modesUsed, ['explain']);
    });
});

test('a teacher cannot open another class session', async (t) => {
    await withPlatformOn(async () => {
        t.mock.method(HomeworkHelpSession, 'findOne', () => chain(sessionB));
        t.mock.method(Student, 'findOne', () => chain({ ...studentB, enrolledClasses: [] }));
        t.mock.method(Teacher, 'findOne', () => chain({ _id: teacherId }));
        t.mock.method(Class, 'find', () => chain([{ _id: classA, name: '5A' }]));

        await assert.rejects(
            () => getHomeworkForStaffSession({ schoolId, user: teacherUser, isAdmin: false, sessionId: String(sessionB._id) }),
            (error) => error.statusCode === 403 && error.code === 'TUTOR_HOMEWORK_OUT_OF_SCOPE'
        );
    });
});

test('an admin opens any session and sees the flags, modes and the student name', async (t) => {
    await withPlatformOn(async () => {
        t.mock.method(HomeworkHelpSession, 'findOne', () => chain({
            ...sessionB,
            problems: [{ index: 0, label: '1', text: '{{student}} wrote this', status: 'open', maxTriesReached: true }]
        }));
        t.mock.method(Student, 'findOne', () => chain({ ...studentB, enrolledClasses: [] }));
        t.mock.method(Class, 'findOne', () => chain({ _id: classB, name: '5B' }));

        const data = await getHomeworkForStaffSession({
            schoolId,
            user: adminUser,
            isAdmin: true,
            sessionId: String(sessionB._id)
        });
        assert.equal(data.student.name, 'Omar Salem');
        assert.equal(data.student.className, '5B');
        assert.equal(data.session.safetyFlagCount, 1);
        assert.deepEqual(data.session.safetyFlags, ['safeguarding']);
        assert.deepEqual(data.session.modesUsed, ['explain']);
        assert.equal(data.session.messages[0].safetyFlag, 'safeguarding');
        assert.equal(data.session.problems[0].text, 'Omar Salem wrote this');
    });
});

test('an unknown session id is a plain not-found', async (t) => {
    await withPlatformOn(async () => {
        t.mock.method(HomeworkHelpSession, 'findOne', () => chain(null));
        await assert.rejects(
            () => getHomeworkForStaffSession({
                schoolId,
                user: adminUser,
                isAdmin: true,
                sessionId: String(new mongoose.Types.ObjectId())
            }),
            (error) => error.statusCode === 404 && error.code === 'HOMEWORK_NOT_FOUND'
        );
    });
});