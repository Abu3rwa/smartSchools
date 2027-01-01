import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import {
    getMyStudentRecord, getMyStudentRecordById, getMyStudentRecordHistory, getMyStudentTasks, submitTaskByStudent
} from '../controllers/plpV2Controller.js';
import PlpCycle from '../models/PlpCycle.js';
import PlpInteraction from '../models/PlpInteraction.js';
import PlpStudentRecord from '../models/PlpStudentRecord.js';
import PlpTask from '../models/PlpTask.js';
import { toStudentVisibleRecord } from '../services/plpPrivacyService.js';
import { createGrowthSchool } from './helpers/growthSchool.js';
import { call } from './helpers/memoryDb.js';

let school;
let task;
const SECRET = 'STAFF-ONLY';
const PRIVATE_KEYS = [
    'scores', 'traitScoreEntries', 'weightedScore', 'overrideReason', 'aiSuggestedScore', 'awardCandidate', 'awardDecision',
    'awardDecisionReason', 'recommendedActivities', 'familyWords', 'originalNote', 'aiRationale', 'aiConfidence', 'supportCase',
    'teacherProgressNote', 'reviewNote', 'teacherFollowUpAction', 'notificationError', 'createdBy', 'updatedBy'
];
const row = (model, _id) => school.db.rows(model).find((item) => String(item._id) === String(_id));
const ask = (handler, extra = {}) => call(handler, { ...school.as('student'), ...extra });
const send = (row, note = 'I did it') => ask(submitTaskByStudent, { params: { taskId: String(row._id) }, body: { studentCompletionNote: note } });
const keysOf = (value) => (value && typeof value === 'object'
    ? Object.entries(value).flatMap(([key, item]) => [key, ...keysOf(item)])
    : []);
const assertPrivate = (body, name) => {
    const sent = JSON.parse(JSON.stringify(body));
    assert.ok(!JSON.stringify(sent).includes(SECRET), `${name} sends staff words`);
    assert.deepEqual(keysOf(sent).filter((key) => PRIVATE_KEYS.includes(key)), [], name);
};

before(() => {
    school = createGrowthSchool();
    const { ids, people } = school;
    for (const recordId of [ids.record1, ids.record2]) {
        Object.assign(row(PlpStudentRecord, recordId), {
            focusTrait: ids.kind,
            evidenceCount: 3,
            scores: { coreTrait: 2 },
            traitScoreEntries: { [String(ids.kind)]: { score: 2, overrideReason: SECRET } },
            weightedScore: 2.4,
            awardCandidate: true,
            awardDecision: 'not_selected',
            awardDecisionReason: SECRET,
            recommendedActivities: [SECRET],
            familyWords: { message: SECRET }
        });
    }
    const goal = school.goal({ teacherProgressNote: SECRET, reviewNote: SECRET });
    task = school.task(goal, { teacherFollowUpAction: SECRET, notificationError: SECRET, updatedBy: people.teacher._id });
    school.note({ originalNote: SECRET, aiRationale: SECRET, aiConfidence: 0.4, supportCase: ids.skill });
    school.note({ visibility: 'staff', note: SECRET });
});
after(() => school.db.restore());

test('no student answer holds scores, award reasons or staff notes', async () => {
    const answers = {
        'the newest record': await ask(getMyStudentRecord),
        'one record': await ask(getMyStudentRecordById, { params: { recordId: String(school.ids.record1) } }),
        'the list of rounds': await ask(getMyStudentRecordHistory),
        'the tasks': await ask(getMyStudentTasks),
        'a sent task': await send(task)
    };
    for (const [name, response] of Object.entries(answers)) {
        assert.equal(response.statusCode, 200, name);
        assert.ok(response.body.data, name);
        assertPrivate(response.body, name);
    }
});

test('the student page still gets everything it shows', async () => {
    const { ids } = school;
    const { record, evidence, goals, tasks } = (await ask(getMyStudentRecordById, { params: { recordId: String(ids.record1) } })).body.data;
    assert.equal(String(record._id), String(ids.record1));
    assert.equal(record.cycle.title, 'Round 1');
    assert.equal(record.focusTrait.name, 'Kindness');
    assert.equal(record.teacher.firstName, 'Huda');
    assert.equal(record.class.name, '5-Z');
    assert.deepEqual([record.level, record.evidenceCount, record.month, record.status, record.academicYear], ['developing', 3, 10, 'in_progress', '2026-2027']);
    assert.deepEqual(evidence.map((item) => [item.note, item.type, item.traitId.name]), [['Sami helped a friend.', 'positive_example', 'Kindness']]);
    assert.equal(goals.length, 1);
    assert.equal(tasks.length, 1);
});

test('a new staff field on a record stays private until someone allows it', () => {
    assert.equal('newStaffField' in toStudentVisibleRecord({ _id: '1', newStaffField: SECRET }), false);
});

test('a student cannot send a task in a closed round, and nothing changes', async () => {
    const { ids } = school;
    const goal = school.goal({ plpRecord: ids.record2 });
    const record = row(PlpStudentRecord, ids.record2);
    record.status = 'locked';
    row(PlpCycle, ids.round2).status = 'closed';
    const actions = school.db.rows(PlpInteraction).length;
    for (const status of ['assigned', 'in_progress', 'needs_revision', 'submitted_by_student']) {
        const closed = school.task(goal, { status });
        const response = await send(closed);
        assert.equal(response.statusCode, 409, status);
        assert.equal(response.body.code, 'ROUND_CLOSED');
        assert.match(response.body.message, /round is closed/);
        assert.equal(row(PlpTask, closed._id).status, status);
        assert.equal(row(PlpTask, closed._id).studentCompletionNote, undefined);
    }
    assert.equal(school.db.rows(PlpInteraction).length, actions);
    // The admin opens the record again, or the teacher has only submitted it.
    for (const status of ['in_progress', 'submitted']) {
        record.status = status;
        const open = school.task(goal);
        assert.equal((await send(open)).statusCode, 200, status);
        assert.equal(row(PlpTask, open._id).status, 'submitted_by_student');
    }
});
