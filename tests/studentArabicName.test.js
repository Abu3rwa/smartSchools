import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import Student from '../models/Student.js';
import { updateStudent } from '../controllers/studentController.js';

const baseStudent = () => ({
    school: new mongoose.Types.ObjectId(),
    studentId: 'S-1',
    firstName: 'Ruvan',
    lastName: 'Alhaj',
    dateOfBirth: new Date('2018-03-01'),
    gender: 'female',
    academicYear: '2026-2027'
});

test('a student may have an Arabic name, trimmed and optional', () => {
    const withName = new Student({ ...baseStudent(), arabicName: '  روفان الحاج  ' });
    assert.equal(withName.validateSync(), undefined);
    assert.equal(withName.arabicName, 'روفان الحاج');

    const withoutName = new Student(baseStudent());
    assert.equal(withoutName.validateSync(), undefined);
    assert.equal(withoutName.arabicName, '');
});

test('an Arabic name longer than 120 characters is refused', () => {
    const student = new Student({ ...baseStudent(), arabicName: 'ا'.repeat(121) });
    assert.match(student.validateSync()?.errors?.arabicName?.message || '', /120/);
});

test('updating a student saves the Arabic name', async (t) => {
    t.mock.method(Student, 'findById', () => ({
        populate: async () => ({ _id: 'student-1', user: null, email: null, studentEmail: null })
    }));
    let savedUpdates = null;
    const updatedStudent = { _id: 'student-1', arabicName: 'روفان' };
    t.mock.method(Student, 'findByIdAndUpdate', (id, updates) => {
        savedUpdates = updates;
        const query = { populate() { return query; }, then: (resolve) => resolve(updatedStudent) };
        return query;
    });

    const response = await new Promise((resolve, reject) => {
        const res = {
            statusCode: 200,
            status(code) { this.statusCode = code; return this; },
            json(body) { this.body = body; resolve(this); return this; }
        };
        updateStudent({
            schoolId: 'school-1',
            user: { role: 'admin', _id: 'admin-1' },
            params: { id: 'student-1' },
            body: { arabicName: 'روفان', firstName: 'Ruvan' }
        }, res, reject);
    });

    assert.equal(response.statusCode, 200);
    assert.equal(savedUpdates.arabicName, 'روفان');
    assert.equal(savedUpdates.firstName, 'Ruvan');
});
