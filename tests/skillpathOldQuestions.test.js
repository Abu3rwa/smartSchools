import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import GameAssignment from '../models/GameAssignment.js';
import GameAttempt from '../models/GameAttempt.js';
import GamePack from '../models/GamePack.js';
import GameProfile from '../models/GameProfile.js';
import GameRewardEvent from '../models/GameRewardEvent.js';
import GameSession from '../models/GameSession.js';
import School from '../models/School.js';
import { getProgress, getToday, startToday } from '../controllers/languageGameStudentController.js';
import PracticeAttempt from '../models/PracticeAttempt.js';
import PracticeSession from '../models/PracticeSession.js';
import ReteachCycle from '../models/ReteachCycle.js';
import StandardQuestionPool from '../models/StandardQuestionPool.js';
import {
    buildOldQuestionReport, countStudentHistory, readBackup, removeOldQuestions, restoreOldQuestions
} from '../services/skillpath/oldQuestions.js';
import { call, id } from './helpers/memoryDb.js';
import { createSkillpathSchool } from './helpers/skillpathSchool.js';

const { EJSON } = mongoose.mongo.BSON;
const school = createSkillpathSchool([School, PracticeAttempt, PracticeSession, ReteachCycle, StandardQuestionPool]);
const { db, ids, students } = school;
const otherSchool = id();
const oldPack = id();

const setUp = () => {
    school.reset();
    const item = (number, extra) => ({ externalId: `q${number}`, type: 'true_false', prompt: `Question ${number}`, correctAnswer: 'true', ...extra });
    const items = Array.from({ length: 10 }, (_, index) => item(index, { standardId: ids.nouns }));
    db.seedRaw(School, { _id: ids.school, name: 'Demo School' }, { _id: otherSchool, name: 'Other School' });
    db.seedRaw(GamePack,
        // Packs made before the change have no origin at all.
        { _id: oldPack, school: ids.school, key: 'old', title: 'Old', status: 'published', items: [item(1), item(2)], createdAt: new Date('2026-10-01') },
        { _id: id(), school: ids.school, key: 'draft', title: 'Draft', status: 'draft', origin: 'studio', items: [item(3)] },
        { _id: id(), school: otherSchool, key: 'old', title: 'Old', status: 'published', items: [item(1)] },
        { _id: id(), school: ids.school, key: 'new', title: 'New', status: 'published', origin: 'publish', classIds: [ids.five], subject: ids.ela, items, publishedRevision: { version: 1, items } });
    db.seedRaw(GameAssignment, { _id: id(), school: ids.school, pack: oldPack, status: 'open', studentIds: [students[0]._id], items: [item(1)] });
    db.seedRaw(GameSession, { _id: id(), school: ids.school, student: students[0]._id, pack: oldPack, status: 'completed', items: [item(1)], answeredCount: 1, correctCount: 1, completedAt: new Date() });
    db.seedRaw(GameAttempt, { _id: id(), school: ids.school, student: students[0]._id, pack: oldPack, itemId: 'q1', skillId: id(), correct: true, answeredAt: new Date() });
    db.seedRaw(GameRewardEvent, { _id: id(), school: ids.school, student: students[0]._id, amount: 10 });
    db.seedRaw(GameProfile, { _id: id(), school: ids.school, student: students[0]._id, xp: 10, practiceDays: [] });
};
const historyModels = [GameSession, GameAttempt, GameRewardEvent, GameProfile];

test('the report counts old questions per school, and reading it changes nothing', async () => {
    setUp();
    const before = JSON.stringify([GamePack, GameAssignment, ...historyModels].map((model) => db.rows(model)));
    const report = await buildOldQuestionReport();
    assert.deepEqual(report.rows.map((row) => [row.schoolName, row.sets, row.published, row.questions, row.openWork]), [
        ['Demo School', 2, 1, 3, 1], ['Other School', 1, 1, 1, 0]
    ]);
    assert.equal(JSON.stringify([GamePack, GameAssignment, ...historyModels].map((model) => db.rows(model))), before);
    assert.equal(JSON.stringify(report).includes(String(students[0]._id)), false);
});

test('removing takes only old questions, keeps every student record, and the new pages still work', async () => {
    setUp();
    const history = JSON.stringify(historyModels.map((model) => db.rows(model)));
    const counts = await countStudentHistory({ schoolId: ids.school });
    const report = await buildOldQuestionReport({ schoolId: ids.school });
    const backup = EJSON.parse(EJSON.stringify(await readBackup(report), { relaxed: false }), { relaxed: false });
    assert.deepEqual(await removeOldQuestions(backup), { removed: 2, closed: 1 });
    assert.deepEqual(db.rows(GamePack).map((pack) => pack.title).sort(), ['New', 'Old']);
    assert.equal(db.rows(GameAssignment)[0].status, 'closed');
    assert.equal(JSON.stringify(historyModels.map((model) => db.rows(model))), history);
    assert.deepEqual(await countStudentHistory({ schoolId: ids.school }), counts);

    const me = school.student(0);
    assert.equal((await call(getToday, me())).body.data.subjects[0].practice.total, 10);
    assert.equal((await call(startToday, me({ body: { subjectId: String(ids.ela) } }))).statusCode, 201);
    assert.equal((await call(getProgress, me())).statusCode, 200);
});

test('a backup puts everything back', async (t) => {
    setUp();
    t.mock.method(GamePack.collection, 'insertOne', async (doc) => { db.seedRaw(GamePack, doc); });
    const before = db.rows(GamePack).map((pack) => String(pack._id)).sort();
    const backup = EJSON.parse(EJSON.stringify(await readBackup(await buildOldQuestionReport()), { relaxed: false }), { relaxed: false });
    await removeOldQuestions(backup);
    assert.deepEqual(await restoreOldQuestions(backup), { restored: 3, reopened: 1 });
    assert.deepEqual(db.rows(GamePack).map((pack) => String(pack._id)).sort(), before);
    assert.equal((await restoreOldQuestions(backup)).restored, 0);
});
