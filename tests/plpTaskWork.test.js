// A task that names the student's own work, from the teacher's form to "done".
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import {
    closeCycle, createTask, getGoalTaskWork, getMyStudentRecordById, getMyStudentTasks, reviewTaskByTeacher, updateTask
} from '../controllers/plpV2Controller.js';
import PlpCycle from '../models/PlpCycle.js';
import PlpInteraction from '../models/PlpInteraction.js';
import PlpStudentRecord from '../models/PlpStudentRecord.js';
import PlpTask from '../models/PlpTask.js';
import PracticeSession from '../models/PracticeSession.js';
import ReadingAssignment from '../models/ReadingAssignment.js';
import ReadingCompletion from '../models/ReadingCompletion.js';
import SimplifiedText from '../models/SimplifiedText.js';
import SpellingSession from '../models/SpellingSession.js';
import StandardAssignment from '../models/StandardAssignment.js';
import StandardsGradebookEntry from '../models/StandardsGradebookEntry.js';
import WritingAssignment from '../models/WritingAssignment.js';
import WritingProject from '../models/WritingProject.js';
import { finishLinkedTasks } from '../services/plpTaskWorkService.js';
import { loadGoals } from '../services/studentGrowth/goalService.js';
import { requireClass } from '../services/studentGrowth/scopeService.js';
import { createGrowthSchool, YEAR } from './helpers/growthSchool.js';
import { call, id } from './helpers/memoryDb.js';

let school;
before(() => { school = createGrowthSchool(); });
after(() => school.db.restore());

const find = (model, _id) => school.db.rows(model).find((row) => String(row._id) === String(_id));
const seed = (model, row) => { const full = { _id: id(), school: school.ids.school, ...row }; school.db.seedRaw(model, full); return full; };
const reading = (extra = {}) => {
    const text = seed(SimplifiedText, { title: 'The Kind Fox' });
    return seed(ReadingAssignment, { text: text._id, academicYear: YEAR, students: [school.ids.sami], isActive: true, isPublished: true, ...extra });
};
const writing = (extra = {}) => seed(WritingAssignment, { title: 'My best day', academicYear: YEAR, students: [school.ids.sami], isActive: true, isTemplate: false, ...extra });
const spelling = (extra = {}) => seed(SpellingSession, { student: school.ids.sami, status: 'scheduled', assessmentType: 'formal-spelling-test', curriculumWeek: 4, ...extra });
const academic = (sessionType = 'practice', extra = {}) => seed(StandardAssignment, {
    title: 'Find the main idea', class: school.ids.z, standard: school.ids.skill, academicYear: YEAR, students: [], isActive: true,
    practiceConfig: { sessionType }, questionWorkflow: { status: 'published' }, assessmentConfig: { resultsVisibility: 'manual_release' }, ...extra
});
const MAKE = { reading, writing, spelling, academic };
const finish = {
    reading: (work) => seed(ReadingCompletion, { student: school.ids.sami, assignment: work._id, correctCount: 8, totalCount: 10, completedAt: new Date() }),
    writing: (work) => seed(WritingProject, { student: school.ids.sami, assignment: work._id, stage: 'completed' }),
    spelling: (work) => Object.assign(find(SpellingSession, work._id), { status: 'completed', correctCount: 9, mistakeCount: 1 }),
    academic: (work) => seed(PracticeSession, { student: school.ids.sami, assignment: work._id, status: 'completed', questionsAnswered: 5, correctCount: 4, createdAt: new Date() })
};

const as = (who, extra) => ({ ...school.as(who), ...extra });
const add = (goal, work, kind, who = 'teacher') => call(createTask, as(who, {
    params: { goalId: String(goal._id) }, body: { title: 'Do the work', linkedWork: { kind, targetId: String(work._id) } }
}));
const studentTask = async (taskId) => (await call(getMyStudentTasks, school.as('student'))).body.data.find((row) => String(row._id) === String(taskId));
const staffTask = async (goal, taskId) => {
    const req = school.as('teacher');
    const { scope, classroom } = await requireClass(req, school.ids.z);
    const goals = await loadGoals({ req, scope, classes: [classroom], studentId: school.ids.sami });
    return goals.find((row) => row.id === String(goal._id)).tasks.find((row) => row.id === String(taskId));
};

test('end to end: the teacher links each kind of work, the student finishes it, and the task is done', async () => {
    const places = { reading: /^\/portal\/reading\/view\//, writing: /^\/portal\/writing$/, spelling: /^\/portal\/spelling\/student$/, academic: /^\/portal\/practice\// };
    const scores = { reading: { correct: 8, total: 10 }, writing: null, spelling: { correct: 9, total: 10 }, academic: { correct: 4, total: 5 } };
    for (const kind of Object.keys(MAKE)) {
        const goal = school.goal();
        const work = MAKE[kind]();
        const choices = (await call(getGoalTaskWork, as('teacher', { params: { goalId: String(goal._id) } }))).body.data;
        assert.ok(choices.some((row) => row.kind === kind && row.id === String(work._id)), `${kind} is on the list`);

        const made = await add(goal, work, kind);
        assert.equal(made.statusCode, 201, kind);
        const taskId = made.body.data._id;

        const before = await studentTask(taskId);
        assert.equal(before.status, 'assigned');
        assert.equal(before.work.state, 'not_started', kind);
        assert.match(before.work.to, places[kind]);

        finish[kind](work);
        const done = await studentTask(taskId);
        assert.equal(done.status, 'completed', `${kind} marks the task done`);
        assert.ok(done.completedAt);
        assert.deepEqual(done.work.score, scores[kind]);
        assert.equal(find(PlpTask, taskId).status, 'completed', 'and it is saved');

        const seen = await staffTask(goal, taskId);
        assert.equal(seen.done, true);
        assert.equal(seen.work.state, 'done');
        const logged = school.db.rows(PlpInteraction).filter((row) => String(row.plpTask) === String(taskId) && row.payload?.byWork === kind);
        assert.equal(logged.length, 1, 'written once in the history');
    }
});

test('the teacher sees the task done even when the student never opens the plan', async () => {
    const goal = school.goal();
    const work = reading();
    const { body } = await add(goal, work, 'reading');
    finish.reading(work);
    assert.equal((await staffTask(goal, body.data._id)).status, 'completed');
});

test('a task that the teacher opens again stays open', async () => {
    const goal = school.goal();
    const work = reading();
    const taskId = (await add(goal, work, 'reading')).body.data._id;
    finish.reading(work);
    await studentTask(taskId);
    await call(reviewTaskByTeacher, as('teacher', { params: { taskId: String(taskId) }, body: { status: 'needs_revision' } }));
    assert.equal((await studentTask(taskId)).status, 'needs_revision');
    // Saving the same link again does not start it over.
    await call(updateTask, as('teacher', { params: { taskId: String(taskId) }, body: { linkedWork: { kind: 'reading', targetId: String(work._id) } } }));
    assert.equal((await studentTask(taskId)).status, 'needs_revision');
});

test('a test is done when it is handed in, but the student sees no score before the release', async () => {
    const goal = school.goal();
    const work = academic('assessment');
    const taskId = (await add(goal, work, 'academic')).body.data._id;
    const entry = seed(StandardsGradebookEntry, { student: school.ids.sami, assignment: work._id, status: 'in_progress', score: 3, maxScore: 10 });
    assert.equal((await studentTask(taskId)).status, 'assigned');
    find(StandardsGradebookEntry, entry._id).status = 'submitted';
    const sent = await studentTask(taskId);
    assert.deepEqual([sent.status, sent.work.state, sent.work.score], ['completed', 'handed_in', null]);
    assert.deepEqual((await staffTask(goal, taskId)).work.score, { correct: 3, total: 10 });
    find(StandardsGradebookEntry, entry._id).status = 'released';
    assert.deepEqual((await studentTask(taskId)).work.score, { correct: 3, total: 10 });
});

test('feedback that the teacher has not published is not told to the student', async () => {
    const goal = school.goal();
    const work = writing();
    const taskId = (await add(goal, work, 'writing')).body.data._id;
    const project = seed(WritingProject, { student: school.ids.sami, assignment: work._id, stage: 'feedback_ready' });
    const task = await studentTask(taskId);
    assert.deepEqual([task.status, task.work.state, task.work.to], ['assigned', 'sent', `/portal/writing/project/${project._id}`]);
});

test('a teacher cannot link work that is not this student\'s', async () => {
    const goal = school.goal();
    const count = school.db.rows(PlpTask).length;
    const { ids } = school;
    const wrong = [
        ['reading', reading({ students: [ids.hala] })], ['reading', reading({ school: ids.other })], ['reading', reading({ isPublished: false })],
        ['writing', writing({ students: [ids.hala] })], ['spelling', spelling({ student: ids.hala })],
        ['academic', academic('practice', { class: ids.q })], ['academic', academic('practice', { students: [ids.hala] })],
        ['academic', academic('practice', { questionWorkflow: { status: 'draft' } })], ['lunch', reading()]
    ];
    for (const [kind, work] of wrong) await assert.rejects(add(goal, work, kind), (error) => error.statusCode === 400, kind);
    assert.equal(school.db.rows(PlpTask).length, count);
});

test('only people who may change the goal can see the student\'s work list', async () => {
    const goal = school.goal();
    const ask = (who) => call(getGoalTaskWork, as(who, { params: { goalId: String(goal._id) } }));
    for (const who of ['otherTeacher', 'english']) await assert.rejects(ask(who), (error) => error.statusCode === 403, who);
    assert.equal((await ask('foreign')).statusCode, 404);
});

test('finished work is not on the list, and a hidden reading does not show its title', async () => {
    const goal = school.goal();
    const done = reading();
    finish.reading(done);
    const open = reading();
    const taskId = (await add(goal, open, 'reading')).body.data._id;
    const list = (await call(getGoalTaskWork, as('teacher', { params: { goalId: String(goal._id) } }))).body.data.map((row) => row.id);
    assert.ok(list.includes(String(open._id)));
    assert.ok(!list.includes(String(done._id)));
    find(ReadingAssignment, open._id).isPublished = false;
    const task = await studentTask(taskId);
    assert.deepEqual([task.status, task.work.state, task.work.title, task.work.to], ['assigned', 'closed', '', '']);
});

test('the link can be taken off, and old tasks without one stay as they were', async () => {
    const goal = school.goal();
    const taskId = (await add(goal, reading(), 'reading')).body.data._id;
    await call(updateTask, as('teacher', { params: { taskId: String(taskId) }, body: { linkedWork: null } }));
    assert.equal((await studentTask(taskId)).work, null);
    const old = await studentTask(school.task(goal)._id);
    assert.deepEqual([old.status, old.work, old.roundClosed], ['assigned', null, false]);
});

test('PDFs and files mark finished work first', async () => {
    const goal = school.goal();
    const work = spelling();
    const taskId = (await add(goal, work, 'spelling')).body.data._id;
    finish.spelling(work);
    await finishLinkedTasks({ schoolId: school.ids.school, filter: { plpRecord: school.ids.record1 } });
    assert.equal(find(PlpTask, taskId).status, 'completed');
});

// Last, because it closes Round 2.
test('closing a round counts work finished before it, and changes nothing after it', async () => {
    const { ids } = school;
    const goal = school.goal({ plpRecord: ids.record2 });
    const [first, second] = [reading(), reading()];
    const firstTask = (await add(goal, first, 'reading')).body.data._id;
    const secondTask = (await add(goal, second, 'reading')).body.data._id;
    finish.reading(first);
    assert.equal((await call(closeCycle, as('admin', { params: { id: String(ids.round2) } }))).statusCode, 200);
    assert.equal(find(PlpCycle, ids.round2).status, 'closed');
    assert.equal(find(PlpStudentRecord, ids.record2).status, 'locked');
    assert.equal(find(PlpTask, firstTask).status, 'completed');
    finish.reading(second);
    const late = await studentTask(secondTask);
    assert.deepEqual([late.status, late.roundClosed], ['assigned', true]);
    const { tasks } = (await call(getMyStudentRecordById, as('student', { params: { recordId: String(ids.record2) } }))).body.data;
    assert.ok(tasks.every((task) => task.roundClosed));
});
