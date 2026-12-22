import test from 'node:test';
import assert from 'node:assert/strict';

import { generateQuestion } from '../controllers/standardsPracticeController.js';
import StandardAssignment from '../models/StandardAssignment.js';
import Student from '../models/Student.js';

const chain = (value) => {
    const query = { populate: () => query };
    query.then = (resolve, reject) => Promise.resolve(value).then(resolve, reject);
    return query;
};

const start = (t, assignment) => {
    t.mock.method(Student, 'findOne', () => chain({ _id: 's1', currentClass: 'c1' }));
    t.mock.method(StandardAssignment, 'findById', () => chain(assignment));
    return new Promise((resolve, reject) => {
        const res = { status: (status) => ({ json: (body) => resolve({ status, ...body }) }) };
        generateQuestion(
            { body: { assignmentId: '507f1f77bcf86cd799439011' }, user: { _id: 'u1' }, schoolId: 'school1', query: {}, headers: {} },
            res,
            reject
        );
    });
};

test('a student who opens a practice the teacher took back is told so', async (t) => {
    const answer = await start(t, { isActive: false });
    assert.deepEqual([answer.status, answer.code], [404, 'PRACTICE_WITHDRAWN']);
});

test('a practice that never existed is still just not found', async (t) => {
    const answer = await start(t, null);
    assert.deepEqual([answer.status, answer.code], [404, undefined]);
});
