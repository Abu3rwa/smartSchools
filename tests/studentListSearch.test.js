import assert from 'node:assert/strict';
import test from 'node:test';
import mongoose from 'mongoose';

import Class from '../models/Class.js';
import Student from '../models/Student.js';
import Teacher from '../models/Teacher.js';
import TeacherPeriodAssignment from '../models/TeacherPeriodAssignment.js';
import { getStudents } from '../controllers/studentController.js';
import { STUDENT_PICKER_FIELDS, studentSearchConditions } from '../helpers/studentSearch.js';

const classId = new mongoose.Types.ObjectId();
const teacherId = new mongoose.Types.ObjectId();

const listStudents = async (context, query, user = { role: 'teacher', _id: 'u1' }) => {
    const seen = { populated: [] };
    const chain = {
        populate: (path) => { seen.populated.push(path); return chain; },
        select: (fields) => { seen.fields = fields; return chain; },
        lean: () => { seen.lean = true; return chain; },
        sort: () => chain,
        skip: (count) => { seen.skip = count; return chain; },
        limit: () => chain,
        then: (resolve) => resolve([])
    };
    context.mock.method(Student, 'find', (filter) => { seen.filter = filter; return chain; });
    context.mock.method(Student, 'countDocuments', async () => 45);
    const teacherLookup = context.mock.method(Teacher, 'findOne', async () => ({
        _id: teacherId, user: 'u1', assignedClasses: [{ class: classId }]
    }));
    const secondLookup = context.mock.method(Teacher, 'findById', () => { throw new Error('teacher was already loaded'); });
    context.mock.method(Class, 'find', () => ({ distinct: async () => [] }));
    context.mock.method(TeacherPeriodAssignment, 'find', () => ({ distinct: async () => [] }));

    await new Promise((resolve, reject) => {
        const res = { status: () => res, json: (body) => { seen.body = body; resolve(); return res; } };
        getStudents({ query, user, schoolId: 's1' }, res, reject);
    });
    assert.equal(secondLookup.mock.callCount(), 0);
    seen.teacherLookups = teacherLookup.mock.callCount();
    return seen;
};

const matches = (condition, student) => condition.$or.some((option) => {
    const [[field, { $regex, $options }]] = Object.entries(option);
    return new RegExp($regex, $options).test(student[field] || '');
});

test('a teacher search keeps both the search and the teacher\'s own classes', async (context) => {
    const { filter, teacherLookups } = await listStudents(context, { search: 'zzzq' });

    assert.equal(teacherLookups, 1);
    assert.equal(filter.$or, undefined);
    assert.equal(filter.$and.length, 2);
    assert.deepEqual(filter.$and[0].$or.map((option) => Object.keys(option)[0]), ['firstName', 'lastName', 'studentId']);
    assert.deepEqual(filter.$and[1].$or, [
        { enrolledClasses: { $in: [classId] } },
        { currentClass: { $in: [classId] } }
    ]);
});

test('every typed word must match a name or the student ID', () => {
    const student = { firstName: 'Test Student', lastName: 'A', studentId: 'S-104' };
    const found = (search) => studentSearchConditions(search).every((condition) => matches(condition, student));

    assert.equal(found('test student a'), true);
    assert.equal(found('a Test'), true);
    assert.equal(found('s-104'), true);
    assert.equal(found('test zzzq'), false);
    assert.equal(found('.*'), false);
    assert.deepEqual(studentSearchConditions('   '), []);
    assert.deepEqual(studentSearchConditions(undefined), []);
});

test('the picker gets only its own fields, and other lists stay complete', async (context) => {
    const picker = await listStudents(context, { fields: 'picker', page: '2', limit: '20' });
    assert.equal(picker.fields, STUDENT_PICKER_FIELDS);
    assert.equal(picker.lean, true);
    assert.deepEqual(picker.populated, ['currentClass']);
    assert.equal(picker.skip, 20);
    assert.equal(picker.body.data.pagination.totalPages, 3);

    context.mock.restoreAll();
    const full = await listStudents(context, {});
    assert.equal(full.fields, undefined);
    assert.deepEqual(full.populated.sort(), ['currentClass', 'department', 'user']);
});
