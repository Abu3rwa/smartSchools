import assert from 'node:assert/strict';
import test from 'node:test';

import { createStudentMessageService } from '../services/curriculumLoop/studentMessageService.js';

const NOW = new Date('2026-12-22T09:00:00.000Z');
const hoursAgo = (hours) => new Date(NOW.getTime() - hours * 60 * 60 * 1000);

const chain = (value) => {
    const query = { select: () => query, lean: async () => value };
    return query;
};

const setup = ({ status = 'open', closedReason = null, previous = [], students, getCycle } = {}) => {
    const created = [];
    const queries = {};
    const service = createStudentMessageService({
        models: {
            Notification: {
                find: (query) => { queries.notification = query; return chain(previous); },
                insertMany: async (rows) => { created.push(...rows); return rows; }
            },
            Student: {
                find: (query) => {
                    queries.student = query;
                    return chain(students || query._id.$in.map((id) => ({ _id: id, user: `user-${id}` })));
                }
            },
            Subject: { findOne: () => chain({ name: 'English' }) }
        },
        cycles: {
            getCycle: getCycle || (async () => ({
                cycle: {
                    status,
                    closedReason,
                    subjectId: 'english',
                    actions: [{ type: 'practice', refId: 'assignment-1' }],
                    outcomes: {
                        students: [
                            { studentId: 'owes-1', step: 'practice_sent', waiting: { itemId: 'assignment-1' } },
                            { studentId: 'owes-2', step: 'practice_sent', waiting: { itemId: 'assignment-1' } },
                            { studentId: 'met', step: 'done' },
                            { studentId: 'quiz', step: 'quiz_sent', waiting: { itemId: 'quiz-1' } }
                        ]
                    }
                }
            }))
        },
        now: () => NOW
    });
    const send = (kind, studentIds) => service.send({
        req: { schoolId: 'school-1', user: { _id: 'teacher-user' } }, cycleId: 'cycle-1', kind, studentIds
    });
    return { service, send, created, queries };
};

test('reminds only the students who still owe the practice', async () => {
    const { send, created, queries } = setup();
    const result = await send('practice_reminder', ['owes-1', 'owes-1', 'met', 'stranger']);

    assert.deepEqual(result, { sent: ['owes-1'], alreadySent: [], notEligible: ['met', 'stranger'], noAccount: [] });
    assert.equal(created.length, 1);
    assert.equal(created[0].recipient, 'user-owes-1');
    assert.equal(created[0].school, 'school-1');
    assert.equal(created[0].metadata.assignmentId, 'assignment-1');
    assert.equal(queries.student.school, 'school-1');
    assert.equal(queries.notification.school, 'school-1');
});

test('does not remind the same student twice in a day, but may the next day', async () => {
    const reminder = (student, hours) => ({
        student, createdAt: hoursAgo(hours), metadata: { cycleId: 'cycle-1', kind: 'practice_reminder' }
    });
    const { send } = setup({ previous: [reminder('owes-1', 2), reminder('owes-2', 23)] });
    const result = await send('practice_reminder', ['owes-1', 'owes-2']);
    assert.deepEqual(result.alreadySent, ['owes-1']);
    assert.deepEqual(result.sent, ['owes-2']);
});

test('says well done once per round, only to students who met the standard', async () => {
    const first = setup();
    assert.deepEqual((await first.send('well_done', ['met', 'owes-1'])).sent, ['met']);

    const praisedBefore = { student: 'met', createdAt: hoursAgo(24 * 60), metadata: { cycleId: 'cycle-1', kind: 'well_done' } };
    const again = setup({ previous: [praisedBefore] });
    assert.deepEqual(await again.send('well_done', ['met']), { sent: [], alreadySent: ['met'], notEligible: [], noAccount: [] });
    assert.equal(again.created.length, 0);
});

test('reports students without an account instead of dropping them', async () => {
    const { send, created } = setup({ students: [{ _id: 'owes-1', user: null }] });
    const result = await send('practice_reminder', ['owes-1']);
    assert.deepEqual(result.noAccount, ['owes-1']);
    assert.equal(created.length, 0);
});

test('reminds a student of the quiz they still have to do', async () => {
    const { send, created } = setup();
    assert.deepEqual((await send('quiz_reminder', ['quiz', 'owes-1'])).sent, ['quiz']);
    assert.equal(created[0].metadata.assignmentId, 'quiz-1');
});

test('praise still goes out after the round closed because everyone passed', async () => {
    const passed = setup({ status: 'closed', closedReason: 'passed' });
    assert.deepEqual((await passed.send('well_done', ['met'])).sent, ['met']);
    await assert.rejects(passed.send('quiz_reminder', ['quiz']), (error) => error.statusCode === 409);
});

test('refuses a closed round and passes on a refused class', async () => {
    await assert.rejects(setup({ status: 'closed' }).send('well_done', ['met']), (error) => error.statusCode === 409);

    const denied = setup({ getCycle: async () => { throw Object.assign(new Error('no'), { statusCode: 403 }); } });
    await assert.rejects(denied.send('well_done', ['met']), (error) => error.statusCode === 403);
    assert.equal(denied.created.length, 0);
});
