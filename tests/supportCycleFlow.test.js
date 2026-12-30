// One teacher and three made-up students through the whole support cycle, with
// the real services, routes' services, models and quiz controllers.
import assert from 'node:assert/strict';
import test, { after, beforeEach } from 'node:test';
import mongoose from 'mongoose';

import Attendance from '../models/Attendance.js';
import LessonPlan from '../models/LessonPlan.js';
import LiveLesson from '../models/LiveLesson.js';
import MasteryRecord from '../models/MasteryRecord.js';
import Notification from '../models/Notification.js';
import PracticeAttempt from '../models/PracticeAttempt.js';
import PracticeSession from '../models/PracticeSession.js';
import ReteachCycle from '../models/ReteachCycle.js';
import Class from '../models/Class.js';
import CurriculumMap from '../models/CurriculumMap.js';
import School from '../models/School.js';
import StandardAssignment from '../models/StandardAssignment.js';
import StandardQuestionPool from '../models/StandardQuestionPool.js';
import StandardTeacherCheck from '../models/StandardTeacherCheck.js';
import StandardsGradebookEntry from '../models/StandardsGradebookEntry.js';
import SupportCase from '../models/SupportCase.js';
import Teacher from '../models/Teacher.js';
import { finalizeAssessment, overrideAttemptGrading } from '../controllers/standardsPracticeController.js';
import { collectUnitEvidence } from '../services/curriculumLoop/evidence/collectUnitEvidence.js';
import { createRespondService } from '../services/curriculumLoop/respondService.js';
import { reteachCycleService } from '../services/curriculumLoop/reteachCycleService.js';
import { createSupportSettleService } from '../services/curriculumLoop/supportSettleService.js';
import { teacherCheckService } from '../services/curriculumLoop/teacherCheckService.js';
import { unitResultsService } from '../services/curriculumLoop/unitResultsService.js';
import { call, id } from './helpers/memoryDb.js';
import { createSkillpathSchool } from './helpers/skillpathSchool.js';

const YEAR = '2026-2027';
const world = createSkillpathSchool([ReteachCycle, LiveLesson, LessonPlan, Notification, Attendance, SupportCase, MasteryRecord]);
const { db, ids, students } = world;
const [first, second, third] = students.map((student) => String(student._id));
const scope = {
    classId: String(ids.five), subjectId: String(ids.ela), academicYear: YEAR, unitKey: 'u1', standardId: String(ids.nouns)
};

// The quiz controllers read the class's year from the assignment.
const findQuiz = StandardAssignment.findById;
StandardAssignment.findById = (quizId) => {
    const query = findQuiz(quizId);
    const run = async () => {
        const quiz = await query.exec();
        if (quiz?.$set) quiz.class = Class.hydrate(db.rows(Class).find((row) => String(row._id) === String(quiz.class)));
        return quiz;
    };
    const wrapped = { populate: () => wrapped, select: () => wrapped, lean: () => query.lean(), then: (ok, fail) => run().then(ok, fail) };
    return wrapped;
};

// Nothing is ever really sent.
const notices = [];
const respond = createRespondService({
    notifications: { sendStudentAssignmentPostedNotification: async (notice) => { notices.push(notice); } },
    runInBackground: () => {}
});

const pause = (ms = 4) => new Promise((resolve) => { setTimeout(resolve, ms); });
const teacher = (extra = {}) => ({ ...world.teacher(), school: { _id: ids.school }, ...extra });
const WORDS = ['river', 'teacher', 'garden', 'window', 'market', 'bridge', 'doctor', 'island', 'pencil', 'village', 'kitchen', 'farmer'];
let nextWord = 0;
const questions = (count = 5, extra = {}) => Array.from({ length: count }, () => {
    nextWord += 1;
    const word = `${WORDS[nextWord % WORDS.length]}${nextWord}`;
    return {
        questionText: `Which word is a noun in "The ${word} looks bright"?`,
        questionType: 'multiple_choice',
        options: [{ label: 'A', text: word }, { label: 'B', text: 'looks' }, { label: 'C', text: 'bright' }, { label: 'D', text: 'the' }],
        correctAnswer: 'A',
        explanation: `${word} names a thing.`,
        ...extra
    };
});

/** An older class test, before any support. `right` out of 10. */
const seedOldTest = async (rightByStudent) => {
    const assignment = id();
    const at = new Date(Date.now() - 20 * 24 * 60 * 60 * 1000);
    db.seedRaw(StandardAssignment, {
        _id: assignment, school: ids.school, class: ids.five, subject: ids.ela, standard: ids.nouns, teacher: ids.teacher,
        title: 'Unit test', academicYear: YEAR, isActive: true, students: [], assignedDate: at, createdAt: at,
        practiceConfig: { sessionType: 'assessment' }, questionWorkflow: { status: 'published' }
    });
    for (const [student, right] of Object.entries(rightByStudent)) {
        db.seedRaw(StandardsGradebookEntry, {
            _id: id(), school: ids.school, assignment, student, standard: ids.nouns, class: ids.five, subject: ids.ela,
            academicYear: YEAR, status: 'released', percentage: right * 10, score: right, maxScore: 10, totalAnswered: 10,
            correctCount: right, effectiveScore: right / 2.5, submittedAt: at, releasedAt: at, createdAt: at, updatedAt: at
        });
    }
};

beforeEach(async () => {
    world.reset();
    notices.length = 0;
    db.seedRaw(School, { _id: ids.school, name: 'Test school', academicYear: YEAR, settings: {} });
    db.seedRaw(CurriculumMap, {
        _id: id(), school: ids.school, academicYear: YEAR, classId: ids.five, subject: ids.ela, isCurrent: true, status: 'published',
        createdBy: ids.teacherUser, assignedTeachers: [ids.teacherUser], currentUnitKey: 'u1',
        sections: [{ unitKey: 'u1', title: 'Unit 1', items: [{ itemKey: 'i1', standards: [{ standardId: ids.nouns, code: 'DEMO.5.N.1', title: 'Nouns' }] }] }]
    });
    db.rows(Teacher)[0].assignedClasses = [{ class: ids.five, subject: ids.ela }];
    await seedOldTest({ [first]: 3, [second]: 4, [third]: 2 });
});
after(() => db.restore());

let keys = 0;
const newKey = () => `press-key-${keys += 1}`;

const explain = async (studentId, result = 'got_it', extra = {}) => {
    const { req = teacher(), ...body } = extra;
    const saved = await respond.recordInPerson({ req, ...scope, body: { sendKey: newKey(), studentId, result, ...body } });
    await pause();
    return saved;
};
const sendQuiz = async (roundId, studentIds, extra = {}) => {
    const sent = await respond.sendReportQuiz({
        req: teacher(), id: roundId, body: { sendKey: newKey(), studentIds, questions: questions(), title: 'Quiz: Nouns', ...extra }
    });
    await pause();
    return sent;
};

const until = async (check) => {
    for (let turn = 0; turn < 100; turn += 1) {
        if (await check()) return true;
        await pause(3);
    }
    return false;
};

/** The student answers `right` of the quiz's questions, and `unmarked` wait for the teacher. */
const takeQuiz = async ({ assignmentId, studentId, right, unmarked = 0 }) => {
    const assignment = db.rows(StandardAssignment).find((row) => String(row._id) === assignmentId);
    const pool = db.rows(StandardQuestionPool).find((row) => String(row.assignment) === assignmentId);
    const session = id();
    db.seedRaw(PracticeSession, {
        _id: session, school: ids.school, student: studentId, assignment: assignment._id, standard: ids.nouns, status: 'active',
        questionsAnswered: pool.questions.length, createdAt: new Date()
    });
    pool.questions.forEach((question, index) => {
        const waits = index >= pool.questions.length - unmarked;
        db.seedRaw(PracticeAttempt, {
            _id: id(), school: ids.school, student: studentId, assignment: assignment._id, session, standard: ids.nouns,
            questionId: question._id, questionText: question.questionText, questionType: waits ? 'short_answer' : question.questionType,
            attemptNumber: 1, studentAnswer: 'A', correctAnswer: 'A', isCorrect: waits ? null : index < right,
            ...(waits ? { gradingMode: 'rubric' } : {}),
            status: waits ? 'pending_review' : 'answered', answeredAt: new Date(), createdAt: new Date()
        });
    });
    const { user } = students.find((student) => String(student._id) === studentId);
    const res = await call(finalizeAssessment, {
        user: { _id: user, role: 'student' }, schoolId: ids.school, school: { _id: ids.school }, body: { assignmentId }, query: { academicYear: YEAR }
    });
    assert.equal(res.statusCode, 200, res.body?.message);
    await pause(25);
    return res;
};

const roundRow = (roundId) => db.rows(ReteachCycle).find((row) => String(row._id) === roundId);
const readRound = async (roundId) => {
    const { cycles } = await reteachCycleService.listCycles({ req: teacher(), ...scope });
    return cycles.find((cycle) => cycle.id === roundId);
};
const stepsOf = async (roundId) => {
    const { cycle } = await reteachCycleService.getCycle({ req: teacher(), id: roundId });
    return Object.fromEntries(cycle.outcomes.students.map((student) => [student.studentId, student.step]));
};
const results = () => unitResultsService.getUnitResults({ req: teacher(), ...scope });
const needHelp = async () => {
    const { standardSummaries: [summary] } = await results();
    return summary.notYetStudentIds.map(String);
};
const levelOf = async (studentId) => (await results()).cells.find((cell) => cell.studentId === studentId).reported.level;

test('1. Got it, quiz sent, quiz passed: the student is Done and the round closes by itself', async () => {
    const { roundId } = await explain(first);
    assert.deepEqual(await stepsOf(roundId), { [first]: 'ready_for_quiz' });
    const { assignmentId } = await sendQuiz(roundId, [first]);
    assert.deepEqual(await stepsOf(roundId), { [first]: 'quiz_sent' });
    const quiz = db.rows(StandardAssignment).find((row) => String(row._id) === assignmentId);
    assert.equal(quiz.supportLink.unlockAfter, null, 'the quiz is open at once');
    assert.equal(quiz.title, 'Quiz: Nouns');

    await takeQuiz({ assignmentId, studentId: first, right: 5 });

    const round = roundRow(roundId);
    assert.equal(round.status, 'closed');
    assert.equal(round.closedReason, 'passed');
    assert.equal(round.completed.length, 1);
    assert.equal(round.completed[0].percent, 100);
    assert.equal(round.completed[0].sourceId, assignmentId);
    assert.equal(db.rows(Notification).length, 0, 'closing tells the family nothing');
});

test('2. Got it alone closes nothing and changes no level or score', async () => {
    const before = await results();
    const { roundId } = await explain(first, 'got_it', { note: 'Used a picture' });
    const later = await results();
    assert.equal(roundRow(roundId).status, 'open');
    assert.deepEqual(later.cells, before.cells);
    assert.equal(db.rows(StandardTeacherCheck).length, 0);
    const [action] = (await readRound(roundId)).actions;
    assert.equal(action.note, 'Used a picture');
    assert.equal(action.refId, '');
});

test('3. a failed quiz keeps the round open, returns the student, and a second quiz can be sent', async () => {
    const { roundId } = await explain(first);
    const { assignmentId } = await sendQuiz(roundId, [first]);
    await assert.rejects(sendQuiz(roundId, [first]), { code: 'RESPOND_QUIZ_OPEN' });
    await takeQuiz({ assignmentId, studentId: first, right: 2 });

    assert.equal(roundRow(roundId).status, 'open');
    assert.deepEqual(await stepsOf(roundId), { [first]: 'quiz_not_passed' });
    const { outcomes } = await readRound(roundId);
    assert.equal(outcomes.students[0].quiz.percent, 40);
    assert.ok((await needHelp()).includes(first));

    await explain(first);
    assert.equal(db.rows(ReteachCycle).length, 1, 'the help stays in the same round');
    const again = await sendQuiz(roundId, [first]);
    await takeQuiz({ assignmentId: again.assignmentId, studentId: first, right: 4 });
    assert.equal(roundRow(roundId).closedReason, 'passed');
    assert.equal(db.rows(PracticeAttempt).length, 10, 'no answer is ever deleted');
});

const startGroup = async (studentIds, startedAt = new Date()) => {
    const round = await reteachCycleService.createCycle({ req: teacher(), ...scope, decision: 'small_group', studentIds });
    for (const studentId of studentIds) await explain(studentId);
    assert.ok(startedAt);
    return round.id;
};

test('4. in a group of three one student passes: that one is Done and the round stays open', async () => {
    const roundId = await startGroup([first, second, third]);
    const { assignmentId } = await sendQuiz(roundId, [first, second, third]);
    await takeQuiz({ assignmentId, studentId: second, right: 5 });

    assert.equal(roundRow(roundId).status, 'open');
    assert.deepEqual(await stepsOf(roundId), { [first]: 'quiz_sent', [second]: 'done', [third]: 'quiz_sent' });
    await takeQuiz({ assignmentId, studentId: first, right: 5 });
    assert.equal(roundRow(roundId).status, 'open');
    await takeQuiz({ assignmentId, studentId: third, right: 5 });
    assert.equal(roundRow(roundId).closedReason, 'passed');
});

const override = (attempt, isCorrect) => call(overrideAttemptGrading, {
    ...teacher(), params: { attemptId: String(attempt._id) }, body: { isCorrect }, query: { academicYear: YEAR }
});

test('5. a quiz with an unmarked answer waits for marking, then settles after the mark', async () => {
    const { roundId } = await explain(first);
    const { assignmentId } = await sendQuiz(roundId, [first]);
    await takeQuiz({ assignmentId, studentId: first, right: 4, unmarked: 1 });
    assert.deepEqual(await stepsOf(roundId), { [first]: 'waiting_for_marking' });
    assert.equal(roundRow(roundId).status, 'open');
    await assert.rejects(sendQuiz(roundId, [first]), { code: 'RESPOND_QUIZ_OPEN' });

    const res = await override(db.rows(PracticeAttempt).find((row) => row.status === 'pending_review'), true);
    assert.equal(res.statusCode, 200, res.body?.message);
    assert.equal(roundRow(roundId).closedReason, 'passed');
});

test('6. a passed quiz with weak older work: Done, and not listed again; the report level still counts all work', async () => {
    const { roundId } = await explain(first);
    const { assignmentId } = await sendQuiz(roundId, [first]);
    await takeQuiz({ assignmentId, studentId: first, right: 4 });
    assert.equal(roundRow(roundId).closedReason, 'passed');
    assert.equal((await needHelp()).includes(first), false);
    const before = await levelOf(first);
    const evidence = await collectUnitEvidence({
        schoolId: ids.school, classId: ids.five, subjectId: ids.ela, academicYear: YEAR, school: { _id: ids.school },
        unit: { unitKey: 'u1', items: [{ standards: [{ standardId: ids.nouns }] }] }, studentIds: [first]
    });
    assert.equal(evidence.rows.length, 2, 'the weak test is still there');
    assert.ok(Number.isFinite(before));
});

test('7. a later weak result after Done brings the student back, and new help starts a new round', async () => {
    const roundId = await startGroup([first, second]);
    const { assignmentId } = await sendQuiz(roundId, [first]);
    await takeQuiz({ assignmentId, studentId: first, right: 5 });
    assert.equal((await needHelp()).includes(first), false);

    const later = id();
    const at = new Date(Date.now() + 5);
    db.seedRaw(StandardAssignment, {
        _id: later, school: ids.school, class: ids.five, subject: ids.ela, standard: ids.nouns, teacher: ids.teacher, title: 'Test 2',
        academicYear: YEAR, isActive: true, students: [], assignedDate: at, createdAt: at, practiceConfig: { sessionType: 'assessment' }
    });
    db.seedRaw(StandardsGradebookEntry, {
        _id: id(), school: ids.school, assignment: later, student: first, standard: ids.nouns, class: ids.five, subject: ids.ela,
        academicYear: YEAR, status: 'released', percentage: 20, score: 2, maxScore: 10, effectiveScore: 0.8, submittedAt: at, releasedAt: at, createdAt: at
    });
    assert.ok((await needHelp()).includes(first));
    const again = await explain(first);
    assert.notEqual(again.roundId, roundId);
    assert.equal(roundRow(roundId).completed.length, 1, 'the pass stays on record');
    assert.equal(roundRow(roundId).students.length, 2);
});

test('8. a corrected mark takes Done back and reopens the round, and gives it again', async () => {
    const { roundId } = await explain(first);
    const { assignmentId } = await sendQuiz(roundId, [first]);
    await takeQuiz({ assignmentId, studentId: first, right: 4 });
    assert.equal(roundRow(roundId).closedReason, 'passed');

    const attempts = db.rows(PracticeAttempt).map((row) => ({ ...row }));
    await override(attempts[0], false);
    assert.equal(roundRow(roundId).status, 'open');
    assert.deepEqual(roundRow(roundId).completed, []);
    assert.deepEqual(await stepsOf(roundId), { [first]: 'quiz_not_passed' });

    await override(attempts[0], true);
    assert.equal(roundRow(roundId).closedReason, 'passed');
    assert.equal(roundRow(roundId).completed.length, 1);
});

test('8b. a corrected mark never reopens a round the teacher ended, or one whose student is in a newer round', async () => {
    const roundId = await startGroup([first, second]);
    const { assignmentId } = await sendQuiz(roundId, [first]);
    await takeQuiz({ assignmentId, studentId: first, right: 4 });
    const ended = await reteachCycleService.closeCycle({ req: teacher(), id: roundId });
    assert.equal(ended.closedReason, 'ended_by_teacher');
    await override(db.rows(PracticeAttempt)[0], false);
    assert.equal(roundRow(roundId).status, 'closed');

    const other = await explain(third);
    const quiz = await sendQuiz(other.roundId, [third]);
    await takeQuiz({ assignmentId: quiz.assignmentId, studentId: third, right: 4 });
    assert.equal(roundRow(other.roundId).closedReason, 'passed');
    await pause();
    const newer = await reteachCycleService.createCycle({ req: teacher(), ...scope, decision: 'individual', studentIds: [third] });
    await override(db.rows(PracticeAttempt).find((row) => String(row.student) === third), false);
    assert.equal(roundRow(other.roundId).status, 'closed');
    assert.equal(roundRow(newer.id).status, 'open');
});

test('9. two students at two quizzes each never block a third', async () => {
    const roundId = await startGroup([first, second, third]);
    for (let turn = 0; turn < 2; turn += 1) {
        const { assignmentId } = await sendQuiz(roundId, [first, second]);
        await takeQuiz({ assignmentId, studentId: first, right: 1 });
        await takeQuiz({ assignmentId, studentId: second, right: 1 });
        await explain(first);
        await explain(second);
    }
    await assert.rejects(sendQuiz(roundId, [first]), { code: 'REASSESSMENT_CAP_REACHED' });
    await sendQuiz(roundId, [third]);
    const { recheckUsage } = await reteachCycleService.listCycles({ req: teacher(), ...scope });
    const used = Object.fromEntries(recheckUsage.map((entry) => [entry.studentId, entry.used]));
    assert.deepEqual(used, { [first]: 2, [second]: 2, [third]: 1 });
});

test('10. the same press twice records help once and sends one quiz', async () => {
    const sendKey = newKey();
    const [one, two] = await Promise.all([
        explain(first, 'got_it', { sendKey }),
        explain(first, 'got_it', { sendKey })
    ]);
    assert.deepEqual(one, two);
    await explain(first, 'got_it', { sendKey });
    assert.equal(db.rows(ReteachCycle).length, 1);
    assert.equal(roundRow(one.roundId).actions.length, 1);

    // The same again for a round that was already open.
    const secondKey = newKey();
    await explain(first, 'not_yet', { sendKey: secondKey });
    await explain(first, 'not_yet', { sendKey: secondKey });
    assert.equal(roundRow(one.roundId).actions.length, 2);

    await explain(first);
    const quiz = { sendKey: newKey(), questions: questions() };
    const sent = await sendQuiz(one.roundId, [first], quiz);
    assert.deepEqual(await sendQuiz(one.roundId, [first], quiz), sent);
    assert.equal(roundRow(one.roundId).actions.filter((action) => action.type === 'recheck').length, 1);
});

test('11. a paper quiz finishes support only when it counts on the report card', async () => {
    const { roundId } = await explain(first);
    const save = (countsYear) => teacherCheckService.saveCheck({
        req: teacher(), ...scope, studentId: first, score: 4, countsYear
    });
    await save(false);
    assert.equal(roundRow(roundId).status, 'open');
    await pause();
    await save(true);
    assert.equal(roundRow(roundId).closedReason, 'passed');
    assert.equal(roundRow(roundId).completed[0].sourceType, 'teacher_check');
});

test('12. another school or a teacher of another class is refused', async () => {
    const outsider = { ...world.otherTeacher(), school: { _id: ids.school } };
    const { roundId } = await explain(first);
    const quiz = { sendKey: newKey(), studentIds: [first], questions: questions() };
    await assert.rejects(explain(first, 'got_it', { req: outsider }), { statusCode: 403 });
    await assert.rejects(respond.sendReportQuiz({ req: outsider, id: roundId, body: quiz }), { statusCode: 403 });
    const elsewhere = { ...world.admin(), schoolId: id(), school: {} };
    await assert.rejects(explain(first, 'got_it', { req: elsewhere }), { statusCode: 404 });
    await assert.rejects(respond.sendReportQuiz({ req: elsewhere, id: roundId, body: quiz }), { statusCode: 404 });
    assert.equal(roundRow(roundId).actions.length, 1);
});

test('13. when settling fails, the hand-in still succeeds and the student still reads as Done', async (t) => {
    const { roundId } = await explain(first);
    const { assignmentId } = await sendQuiz(roundId, [first]);
    const errors = [];
    const failing = createSupportSettleService({
        evidenceLoader: async () => { throw new Error('database is away'); },
        log: { error: (name) => errors.push(name) }
    });
    await failing.settleAfterQuiz({ schoolId: ids.school, assignmentId });
    assert.deepEqual(errors, ['support_round_settle_failed']);

    // Every write to the round fails while the student hands in.
    t.mock.method(ReteachCycle, 'updateOne', async () => { throw new Error('database is away'); });
    const res = await takeQuiz({ assignmentId, studentId: first, right: 5 });
    assert.equal(res.body.success, true);
    assert.equal(roundRow(roundId).status, 'open');
    assert.deepEqual(await stepsOf(roundId), { [first]: 'done' }, 'worked out when it is read');
    const { outcomes } = await readRound(roundId);
    assert.equal(outcomes.readyToClose, true, 'so the teacher can press Close');
    t.mock.restoreAll();

    const closed = await reteachCycleService.closeCycle({ req: teacher(), id: roundId });
    assert.equal(closed.closedReason, 'passed');
});

test('14. opening the windows saves nothing: only the last press does', async () => {
    const saved = () => [ReteachCycle, StandardAssignment, StandardQuestionPool, Notification].map((model) => db.rows(model).length);
    const before = saved();
    const list = await results();
    for (const purpose of ['in_person', 'quiz', 'practice']) {
        await respond.getPreview({ req: teacher(), ...scope, studentIds: [first], purpose });
    }
    assert.deepEqual(saved(), before);
    assert.deepEqual(await results(), list);
});

test('15. a round from before these fields loads, reads as Done and closes', async () => {
    const roundId = String(id());
    const started = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000);
    const passedAt = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const practice = id();
    db.seedRaw(ReteachCycle, {
        _id: new mongoose.Types.ObjectId(roundId), school: ids.school, academicYear: YEAR, class: ids.five, subject: ids.ela, unitKey: 'u1', standard: ids.nouns,
        decision: 'individual', students: [first], actions: [{ type: 'practice', refModel: 'StandardAssignment', refId: practice, createdAt: started }],
        baseline: { at: started, students: [{ student: first, level: 'not_yet' }] }, status: 'open', createdAt: started
    });
    const row = db.rows(ReteachCycle)[0];
    db.seedRaw(StandardTeacherCheck, {
        _id: id(), school: ids.school, class: ids.five, subject: ids.ela, academicYear: YEAR, student: first, standard: ids.nouns,
        score: 4, countsYear: true, createdAt: passedAt, updatedAt: passedAt
    });
    const [cycle] = (await reteachCycleService.listCycles({ req: teacher(), ...scope })).cycles;
    assert.deepEqual(cycle.completed, []);
    assert.equal(cycle.outcomes.students[0].step, 'done');
    assert.equal(cycle.outcomes.readyToClose, true);
    assert.equal('completed' in row, false, 'reading writes nothing');
    const closed = await reteachCycleService.closeCycle({ req: teacher(), id: cycle.id });
    assert.equal(closed.closedReason, 'passed');
});

test('ending support without a pass changes no level, and the student is listed again', async () => {
    const { roundId } = await explain(first, 'not_yet');
    const before = await results();
    const ended = await reteachCycleService.closeCycle({ req: teacher(), id: roundId });
    assert.equal(ended.closedReason, 'ended_by_teacher');
    assert.deepEqual((await results()).cells, before.cells);
    assert.ok((await needHelp()).includes(first));
});

test('support can be undone until someone passed; a Done record is never undone', async () => {
    const undo = (roundId) => reteachCycleService.updateCycle({ req: teacher(), id: roundId, status: 'undone' });
    const { roundId: alone } = await explain(third);
    assert.equal((await undo(alone)).status, 'undone');

    const { roundId } = await respond.send({
        req: teacher(), ...scope,
        body: { sendKey: newKey(), studentIds: [first, second], decision: 'small_group', practice: questions(4) }
    });
    await explain(first);
    const { assignmentId } = await sendQuiz(roundId, [first]);
    await takeQuiz({ assignmentId, studentId: first, right: 5 });
    await assert.rejects(undo(roundId), { code: 'RETEACH_CYCLE_HAS_DONE' });
    assert.equal(roundRow(roundId).status, 'open');
});

test('a quiz needs help first, and never repeats what was asked aloud', async () => {
    const { roundId } = await explain(first, 'not_yet');
    await assert.rejects(sendQuiz(roundId, [first]), { code: 'REASSESSMENT_CORRECTIVE_REQUIRED' });
    const list = questions();
    await explain(first, 'got_it', { asked: [list[0].questionText] });
    await assert.rejects(sendQuiz(roundId, [first], { questions: list }), { code: 'RESPOND_REPEATED_QUESTION' });
    await sendQuiz(roundId, [first], { questions: list.slice(1) });
});

test('a report quiz takes back the one that still waited for the practice', async () => {
    const { roundId } = await respond.send({
        req: teacher(), ...scope,
        body: { sendKey: newKey(), studentIds: [first, second], decision: 'small_group', practice: questions(4), check: questions(4) }
    });
    await pause();
    assert.deepEqual(await stepsOf(roundId), { [first]: 'practice_sent', [second]: 'practice_sent' });
    await explain(first);
    await sendQuiz(roundId, [first]);
    const locked = db.rows(StandardAssignment).find((row) => row.supportLink?.unlockAfter);
    assert.deepEqual(locked.students.map(String), [second]);
    assert.ok(await until(async () => (await stepsOf(roundId))[first] === 'quiz_sent'));
});
