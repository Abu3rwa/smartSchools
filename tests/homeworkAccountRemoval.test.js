import assert from 'node:assert/strict';
import test from 'node:test';
import mongoose from 'mongoose';

import User from '../models/User.js';
import Student from '../models/Student.js';
import Teacher from '../models/Teacher.js';
import HomeworkHelpSession from '../models/HomeworkHelpSession.js';
import HomeworkHelperPreference from '../models/HomeworkHelperPreference.js';
import userRoutes from '../routes/userRoutes.js';

const TARGET_ID = '6af075f7d1712618b41696b1';
const ACTOR_ID = '6af075f7d1712618b41696b2';
const SCHOOL_ID = new mongoose.Types.ObjectId();
const STUDENT_ID = new mongoose.Types.ObjectId();

const chain = (value) => {
    const proxy = {
        session: () => proxy,
        select: () => proxy,
        populate: () => proxy,
        sort: () => proxy,
        setOptions: () => proxy,
        lean: async () => value,
        then: (resolve, reject) => Promise.resolve(value).then(resolve, reject)
    };
    return proxy;
};

const deleteHandler = () => {
    const layer = userRoutes.stack.find(
        (entry) => entry.route?.path === '/:id' && entry.route.methods.delete
    );
    return layer.route.stack[0].handle;
};

test('permanent account removal deletes the child homework rows in the transaction', async (t) => {
    const transaction = { withTransaction: async (run) => run(), endSession: async () => {} };
    t.mock.method(mongoose, 'startSession', async () => transaction);

    const user = {
        _id: TARGET_ID,
        school: SCHOOL_ID,
        role: 'teacher',
        roles: ['teacher'],
        email: 'old@example.com',
        accountRemovedAt: null,
        save: async () => {}
    };
    t.mock.method(User, 'findById', () => chain(user));
    t.mock.method(User, 'exists', () => chain(false));
    t.mock.method(Student, 'find', () => chain([{ _id: STUDENT_ID }]));
    t.mock.method(Teacher, 'find', () => chain([]));
    t.mock.method(Student, 'updateMany', async () => ({ modifiedCount: 1 }));

    const homeworkCalls = [];
    t.mock.method(HomeworkHelpSession, 'deleteMany', async (filter, options) => {
        homeworkCalls.push({ filter, options });
        return { deletedCount: 2 };
    });
    const preferenceCalls = [];
    t.mock.method(HomeworkHelperPreference, 'deleteMany', async (filter, options) => {
        preferenceCalls.push({ filter, options });
        return { deletedCount: 1 };
    });

    let body = null;
    const res = {
        json: (value) => { body = value; return res; },
        status: () => res
    };
    await deleteHandler()({
        params: { id: TARGET_ID },
        user: { _id: ACTOR_ID },
        body: { confirmEmail: 'old@example.com' }
    }, res);

    assert.equal(body.success, true);
    assert.equal(homeworkCalls.length, 1);
    assert.deepEqual(homeworkCalls[0].filter.student.$in, [STUDENT_ID]);
    assert.equal(String(homeworkCalls[0].filter.school), String(SCHOOL_ID));
    assert.equal(homeworkCalls[0].options.session, transaction);
    assert.equal(preferenceCalls.length, 1);
    assert.deepEqual(preferenceCalls[0].filter.student.$in, [STUDENT_ID]);
    assert.equal(preferenceCalls[0].options.session, transaction);
    assert.equal(String(user.accountRemovedAt instanceof Date), 'true');
});