import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { submitTaskByStudent } from '../controllers/plpV2Controller.js';
import { getLeaderboard, getRecords } from '../controllers/plpController.js';
import PlpStudentRecord from '../models/PlpStudentRecord.js';
import PlpTask from '../models/PlpTask.js';
import { findRecordPlace, listStudentRecords } from '../services/studentGrowth/recordService.js';
import { getGrowthScope, getTeacherScope } from '../services/studentGrowth/scopeService.js';
import { createGrowthSchool, refused } from './helpers/growthSchool.js';
import { call, id } from './helpers/memoryDb.js';

let school;
before(() => { school = createGrowthSchool(); });
after(() => school.db.restore());

const place = (who, recordId, extra = {}) => findRecordPlace({ req: school.as(who), recordId: String(recordId), ...extra });

test('an old record address opens the right student and goal', async () => {
    const { ids } = school;
    const goal = school.goal();
    const task = school.task(goal);
    const wanted = {
        recordId: String(ids.record1), studentId: String(ids.sami), classId: String(ids.z), goalId: String(goal._id), isThisYear: true
    };
    for (const who of ['teacher', 'supervisor', 'admin']) {
        assert.deepEqual(await place(who, ids.record1, { goalId: String(goal._id) }), wanted, who);
        assert.deepEqual(await place(who, ids.record1, { taskId: String(task._id) }), wanted, `${who}, by the task`);
    }
    assert.equal((await place('teacher', ids.record1, { goalId: String(id()) })).goalId, '', 'a goal that is gone opens the student');
});

test('an old record address says nothing to someone who may not open the record', async () => {
    const { ids } = school;
    for (const who of ['otherTeacher', 'otherSupervisor', 'english']) await assert.rejects(place(who, ids.record1), refused(403), who);
    await assert.rejects(place('foreign', ids.record1), refused(404));
    await assert.rejects(place('teacher', ids.strangerRecord), refused(404));
});

test('a subject teacher follows a link only to an academic goal of their subject', async () => {
    const { ids } = school;
    const own = school.goal({ goalType: 'academic', title: 'Read more', linkedSubjectId: ids.english });
    const math = school.goal({ goalType: 'academic', title: 'Add more', linkedSubjectId: ids.math });
    const character = school.goal();
    assert.equal((await place('english', ids.record1, { goalId: String(own._id) })).goalId, String(own._id));
    for (const goal of [math, character]) await assert.rejects(place('english', ids.record1, { goalId: String(goal._id) }), refused(403));
});

test('an address from an older school year opens the record, not this year\'s goals', async () => {
    const { ids, people } = school;
    const old = id();
    school.db.seedRaw(PlpStudentRecord, {
        _id: old, school: ids.school, academicYear: '2025-2026', month: 3, theme: 'hope', teacher: people.teacher._id, class: ids.z, student: ids.sami, status: 'locked'
    });
    assert.equal((await place('admin', old)).isThisYear, false);
    school.db.rows(PlpStudentRecord).splice(school.db.rows(PlpStudentRecord).findIndex((row) => String(row._id) === String(old)), 1);
});

test('a student\'s rounds are listed only for the people who may open them', async () => {
    const list = (who) => listStudentRecords({ req: school.as(who), studentId: school.ids.sami });
    assert.deepEqual((await list('teacher')).map((row) => row.round.title), ['Round 2', 'Round 1']);
    assert.equal((await list('supervisor')).length, 2);
    for (const who of ['otherTeacher', 'otherSupervisor', 'english', 'foreign']) assert.equal((await list(who)).length, 0, who);
});

test('a supervisor can open the page for one of their teachers and for nobody else\'s', async () => {
    const { people } = school;
    const names = async (who, teacher) => (await getTeacherScope(school.as(who), people[teacher]._id)).classes.map((row) => row.name);
    assert.deepEqual(await names('supervisor', 'teacher'), ['5-Z']);
    assert.deepEqual(await names('supervisor', 'otherTeacher'), []);
    assert.deepEqual(await names('admin', 'otherTeacher'), ['5-Q']);
    assert.deepEqual((await getGrowthScope(school.as('supervisor'))).classes.map((row) => row.name), ['5-Z']);
});

test('the record list and the leaderboard give a supervisor only the records of their teachers', async () => {
    const ask = async (handler, who) => (await call(handler, { ...school.as(who), query: { academicYear: '2026-2027', traitId: 'all' } })).body.data;
    const ids = (rows) => new Set(rows.map((row) => String(row._id)));
    const own = ids(await ask(getRecords, 'supervisor'));
    assert.deepEqual(own, new Set([String(school.ids.record1), String(school.ids.record2)]));
    const board = (await ask(getLeaderboard, 'supervisor')).rows.map((row) => String(row.record._id));
    assert.ok(!board.includes(String(school.ids.rubaRecord)));
    assert.equal(ids(await ask(getRecords, 'admin')).has(String(school.ids.rubaRecord)), true);
});

test('a student cannot send a finished task again, and the task stays as it was', async () => {
    const goal = school.goal();
    const stored = (task) => school.db.rows(PlpTask).find((row) => String(row._id) === String(task._id));
    const send = (task) => call(submitTaskByStudent, { ...school.as('student'), params: { taskId: String(task._id) }, body: { studentCompletionNote: 'Again' } });
    for (const status of ['completed', 'reviewed']) {
        const task = school.task(goal, { status, teacherFeedback: 'Good work' });
        const response = await send(task);
        assert.equal(response.statusCode, 409);
        assert.equal(response.body.code, 'TASK_FINISHED');
        assert.match(response.body.message, /already checked/);
        assert.equal(stored(task).status, status);
        assert.equal(stored(task).studentCompletionNote, undefined);
    }
    for (const status of ['assigned', 'in_progress', 'needs_revision', 'submitted_by_student']) {
        const task = school.task(goal, { status });
        assert.equal((await send(task)).statusCode, 200, status);
        assert.equal(stored(task).status, 'submitted_by_student');
    }
});
