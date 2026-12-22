import assert from 'node:assert/strict';
import test from 'node:test';
import mongoose from 'mongoose';
import Class from '../models/Class.js';
import Grade from '../models/Grade.js';
import GradeAuditLog from '../models/GradeAuditLog.js';
import School from '../models/School.js';
import StandardsGradebookEntry from '../models/StandardsGradebookEntry.js';
import Student from '../models/Student.js';
import StudentPromotionDecision from '../models/StudentPromotionDecision.js';
import StudentYearSummary from '../models/StudentYearSummary.js';
import YearChangeRun from '../models/YearChangeRun.js';
import { classRosterFilter } from '../helpers/classRoster.js';
import { runInTenantContext } from '../middleware/tenantIsolation.js';
import { buildPromotionPlan } from '../services/yearChange/promotionPlan.js';
import { runPromotionPlan, undoPromotionRun } from '../services/yearChange/promotionRun.js';
import { clearYearDetails, closeYear, listYears, reopenYear } from '../services/yearChange/yearClose.js';

const id = (end) => `507f1f77bcf86cd7994390${end}`;
const SCHOOL = id('11');
const ADMIN = id('99');
const OLD = '2025-2026';
const NEW = '2026-2027';
const query = (value) => {
    const q = { select: () => q, sort: () => q, lean: async () => value, distinct: async () => value.map((row) => row._id) };
    return q;
};
const cls = (end, grade, section, academicYear, extra = {}) => ({ _id: id(end), name: `${grade}-${section}`, grade, section, academicYear, capacity: 40, ...extra });
const student = (end, classEnd) => ({ _id: id(end), firstName: `S${end}`, lastName: '', currentClass: id(classEnd), academicYear: OLD, status: 'active', department: null, enrolledClasses: [id(classEnd)] });

const stubPlan = (t, { source, target, students, decisions = [], taken = 0 }) => {
    t.mock.method(Class, 'find', (filter) => query(filter.academicYear === OLD ? source : filter.academicYear === NEW ? target : [...source, ...target]));
    t.mock.method(Student, 'find', () => query(students));
    t.mock.method(Student, 'countDocuments', async () => taken);
    t.mock.method(StudentPromotionDecision, 'find', () => query(decisions));
    return () => buildPromotionPlan({ schoolId: SCHOOL, fromAcademicYear: OLD, toAcademicYear: NEW });
};

test('promotion follows Promotion Center decisions', async (t) => {
    const plan = await stubPlan(t, {
        source: [cls('21', 5, 'A', OLD), cls('22', 12, 'A', OLD)],
        target: [cls('23', 5, 'A', NEW), cls('24', 6, 'A', NEW)],
        students: [student('31', '21'), student('32', '21'), student('33', '21'), student('34', '21'), student('35', '22')],
        decisions: [
            { student: id('32'), decisionType: 'hold_review', approvalStatus: 'approved' },
            { student: id('33'), decisionType: 'retain', approvalStatus: 'approved' },
            { student: id('34'), decisionType: 'promote', approvalStatus: 'pending' }
        ]
    })();
    assert.deepEqual(plan.rows.map((row) => [row.action, row.reason, row.toClass?.name || null]), [
        ['promote', null, '6-A'],
        ['stay', 'on_hold', null],
        ['retain', null, '5-A'],
        ['stay', 'decision_not_approved', null],
        ['graduate', null, null]
    ]);
});

test('a full class or a missing grade keeps the student where they are', async (t) => {
    const full = await stubPlan(t, {
        source: [cls('21', 5, 'A', OLD), cls('22', 7, 'A', OLD)],
        target: [cls('24', 6, 'A', NEW, { capacity: 1 })],
        students: [student('31', '21'), student('32', '21'), student('33', '22')]
    })();
    assert.deepEqual(full.rows.map((row) => row.reason), [null, 'class_full', 'no_class']);
    assert.deepEqual(full.counts, { promote: 1, retain: 0, graduate: 0, stay: 2 });
});

test('a run records where students were, and undo puts back only untouched ones', async (t) => {
    const plan = await stubPlan(t, {
        source: [cls('21', 5, 'A', OLD)],
        target: [cls('24', 6, 'A', NEW)],
        students: [student('31', '21'), student('32', '21')]
    })();
    let run;
    t.mock.method(YearChangeRun, 'create', async (doc) => { run = { _id: id('51'), ...doc }; return run; });
    t.mock.method(YearChangeRun, 'updateOne', async (filter, update) => {
        const move = run.moves.find((row) => String(row.student) === String(filter['moves.student']));
        if (move) move.state = update.$set['moves.$.state'];
        return {};
    });
    const writes = [];
    t.mock.method(Student, 'updateOne', async (filter, update) => { writes.push({ filter, update }); return { modifiedCount: 1 }; });

    const result = await runPromotionPlan({ schoolId: SCHOOL, userId: ADMIN, plan });
    assert.equal(result.promoted, 2);
    assert.equal(writes[0].filter.academicYear, OLD, 'only moves a student who is still in the old year');
    assert.equal(writes[0].update.$set.academicYear, NEW);
    assert.equal(String(writes[0].update.$push.classEnrollmentHistory.$each[0].class), id('21'));

    writes.length = 0;
    t.mock.method(YearChangeRun, 'findOne', () => query(run));
    t.mock.method(Grade, 'exists', async (filter) => (String(filter.student) === id('32') ? { _id: 1 } : null));
    t.mock.method(StandardsGradebookEntry, 'exists', async () => null);
    const undo = await undoPromotionRun({ schoolId: SCHOOL, runId: id('51'), userId: ADMIN });
    assert.equal(undo.restored, 1);
    assert.deepEqual(undo.kept.map((row) => [row.studentId, row.reason]), [[id('32'), 'has_marks']]);
    assert.equal(writes[0].filter.academicYear, NEW);
    assert.equal(writes[0].update.$set.academicYear, OLD);
    assert.equal(String(writes[0].update.$set.currentClass), id('21'));
});

test("a class keeps last year's students after they are promoted or graduate", async (t) => {
    t.mock.method(Class, 'find', () => query([cls('21', 5, 'A', OLD)]));
    t.mock.method(Student, 'find', () => query([
        { _id: id('31'), academicYear: NEW, classEnrollmentHistory: [{ academicYear: OLD, class: id('21') }], enrolledClasses: [] },
        { _id: id('32'), academicYear: NEW, classEnrollmentHistory: [{ academicYear: OLD, class: id('22') }, { academicYear: OLD, class: id('21') }], enrolledClasses: [] },
        { _id: id('33'), academicYear: NEW, classEnrollmentHistory: [], enrolledClasses: [id('21')] }
    ]));
    const filter = await classRosterFilter({ schoolId: SCHOOL, classId: id('21') });
    assert.deepEqual(filter.$or[0], { currentClass: id('21'), status: 'active' });
    assert.deepEqual(filter.$or[1]._id.$in, [id('31'), id('33')], 'a student who changed class mid-year counts in the last one');
});

const closedYear = { academicYear: OLD, startDate: new Date('2025-08-01'), endDate: new Date('2026-07-31T23:59:59Z') };
const inClosedYear = (work) => new Promise((resolve, reject) => {
    runInTenantContext(SCHOOL, () => work().then(resolve, reject), { closedAcademicYears: [closedYear] });
});
const gradeDoc = (academicYear) => new Grade({
    school: SCHOOL, student: id('31'), subject: id('61'), class: id('21'), teacher: ADMIN,
    academicYear, gradeType: 'quiz', date: new Date('2026-03-01'), marks: 5, maxMarks: 10, month: 3, semester: 2
});

test('a closed year refuses new, changed and deleted marks', async (t) => {
    t.mock.method(Grade, 'findOne', () => query({ _id: id('71'), academicYear: OLD }));
    const refused = { code: 'ACADEMIC_YEAR_CLOSED', statusCode: 409 };
    await assert.rejects(inClosedYear(() => gradeDoc(OLD).save()), refused);
    await assert.rejects(inClosedYear(() => Grade.insertMany([gradeDoc(OLD).toObject()])), refused);
    await assert.rejects(inClosedYear(async () => Grade.updateOne({ _id: id('71') }, { $set: { marks: 9 } })), refused);
    await assert.rejects(inClosedYear(async () => Grade.deleteMany({ class: id('21') })), refused);
    await assert.rejects(inClosedYear(() => Grade.bulkWrite([{ updateOne: { filter: { _id: id('71') }, update: { $set: { marks: 9 } } } }])), refused);
});

test('other years stay editable while one is closed', async (t) => {
    t.mock.method(Grade, 'findOne', () => query(null));
    const native = t.mock.method(Grade.collection, 'updateOne', async () => ({ acknowledged: true, modifiedCount: 1 }));
    await inClosedYear(async () => Grade.updateOne({ _id: id('72') }, { $set: { marks: 9 } }));
    assert.equal(native.mock.callCount(), 1);
});

const stubSchool = (t, closed = []) => {
    const settings = { currentAcademicYear: NEW, closedAcademicYears: closed };
    t.mock.method(School, 'findById', () => ({ select: async () => ({ settings }) }));
    t.mock.method(School, 'updateOne', async (filter, update) => {
        if (update.$push?.['settings.closedAcademicYears']) settings.closedAcademicYears.push(update.$push['settings.closedAcademicYears']);
        for (const [key, value] of Object.entries(update.$set || {})) settings.closedAcademicYears[0][key.split('.').pop()] = value;
        return {};
    });
    return settings;
};
const aggregate = (rows) => Object.assign(Promise.resolve(rows), { allowDiskUse: async () => rows });
const stubTotals = (t, { liveMarks, savedMarks, marksCount = 2 }) => {
    t.mock.method(Grade, 'countDocuments', async () => marksCount);
    t.mock.method(Grade, 'aggregate', () => aggregate([{ count: 2, marks: liveMarks, maxMarks: 20 }]));
    t.mock.method(StudentYearSummary, 'aggregate', () => aggregate([{ count: 2, marks: savedMarks, maxMarks: 20, standardsCount: 0 }]));
    t.mock.method(StudentYearSummary, 'countDocuments', async () => 1);
    t.mock.method(StandardsGradebookEntry, 'countDocuments', async () => 0);
    t.mock.method(Student, 'countDocuments', async () => 0);
    t.mock.method(Class, 'find', () => query([{ _id: id('21') }]));
    const erased = [];
    for (const model of [Grade, StandardsGradebookEntry, GradeAuditLog]) {
        t.mock.method(model, 'deleteMany', () => {
            erased.push(model.modelName);
            return Object.assign(Promise.resolve({ deletedCount: 1 }), { setOptions: async () => ({ deletedCount: 1 }) });
        });
    }
    return erased;
};

test('closing a year saves monthly totals per subject and kind of work', async (t) => {
    stubSchool(t);
    const key = { student: new mongoose.Types.ObjectId(id('31')), subject: new mongoose.Types.ObjectId(id('61')), semester: 1, month: 9 };
    let call = 0;
    t.mock.method(Grade, 'aggregate', () => aggregate(call++ === 0
        ? [{ _id: { ...key, category: 'quiz' }, count: 2, marks: 15, maxMarks: 20 }, { _id: { ...key, category: 'homework' }, count: 1, marks: 8, maxMarks: 10 }]
        : [{ count: 3, marks: 23, maxMarks: 30 }]));
    t.mock.method(Grade, 'countDocuments', async () => 3);
    t.mock.method(StandardsGradebookEntry, 'aggregate', () => aggregate([]));
    t.mock.method(StandardsGradebookEntry, 'countDocuments', async () => 0);
    t.mock.method(mongoose.model('Attendance'), 'aggregate', () => aggregate([{ _id: { student: id('31'), status: 'absent_excused' }, count: 3 }]));
    t.mock.method(Class, 'find', () => query([cls('21', 5, 'A', OLD)]));
    t.mock.method(Student, 'find', () => query([student('31', '21')]));
    t.mock.method(Student, 'countDocuments', async () => 0);
    for (const name of ['Subject', 'Standard']) t.mock.method(mongoose.model(name), 'find', () => query([{ _id: id('61'), name: 'English' }]));
    let saved;
    t.mock.method(StudentYearSummary, 'bulkWrite', async (operations) => { saved = operations.map((row) => row.updateOne.update.$set); });
    t.mock.method(StudentYearSummary, 'deleteMany', async () => ({}));
    t.mock.method(StudentYearSummary, 'aggregate', () => aggregate([{ count: 3, marks: 23, maxMarks: 30, standardsCount: 0 }]));
    t.mock.method(StudentYearSummary, 'countDocuments', async () => 1);

    const year = await closeYear({ schoolId: SCHOOL, academicYear: OLD, userId: ADMIN });
    assert.equal(year.matches, true);
    assert.ok(year.closedAt);
    assert.equal(saved.length, 1);
    assert.equal(saved[0].className, '5-A');
    assert.deepEqual(saved[0].marks.map((row) => [row.subjectName, row.month, row.category, row.marks, row.maxMarks]), [
        ['English', 9, 'quiz', 15, 20],
        ['English', 9, 'homework', 8, 10]
    ]);
    assert.deepEqual(saved[0].totals, { count: 3, marks: 23, maxMarks: 30, standardsCount: 0 });
    assert.equal(saved[0].attendance.excused, 3);
});

test('the current year cannot be closed', async (t) => {
    stubSchool(t);
    await assert.rejects(closeYear({ schoolId: SCHOOL, academicYear: NEW, userId: ADMIN }), { code: 'YEAR_NOT_PAST' });
});

test('details are cleared only from a closed year, with the year typed and matching totals', async (t) => {
    const settings = stubSchool(t);
    const erased = stubTotals(t, { liveMarks: 15, savedMarks: 14 });
    const clear = (confirmYear) => clearYearDetails({ schoolId: SCHOOL, academicYear: OLD, confirmYear });

    await assert.rejects(clear(OLD), { code: 'YEAR_NOT_CLOSED' });
    settings.closedAcademicYears.push({ ...closedYear });
    await assert.rejects(clear(''), { code: 'CONFIRM_YEAR_REQUIRED' });
    await assert.rejects(clear(OLD), { code: 'SUMMARY_MISMATCH' });
    assert.deepEqual(erased, []);

    stubTotals(t, { liveMarks: 15, savedMarks: 15 });
    const year = await clear(OLD);
    assert.ok(year.clearedAt);
    assert.deepEqual(year.cleared, { marks: 1, standards: 1, markHistory: 1 });
    await assert.rejects(closeYear({ schoolId: SCHOOL, academicYear: OLD, userId: ADMIN }), { code: 'YEAR_CLEARED' });
    await assert.rejects(reopenYear({ schoolId: SCHOOL, academicYear: OLD, userId: ADMIN, reason: 'fix' }), { code: 'YEAR_CLEARED' });
});

test('marks the totals missed stop the clearing, even when the totals agree', async (t) => {
    const settings = stubSchool(t);
    settings.closedAcademicYears.push({ ...closedYear });
    const erased = stubTotals(t, { liveMarks: 15, savedMarks: 15, marksCount: 3 });

    await assert.rejects(
        clearYearDetails({ schoolId: SCHOOL, academicYear: OLD, confirmYear: OLD }),
        { code: 'SUMMARY_MISMATCH' }
    );
    assert.deepEqual(erased, []);
});

test('a clearing that stopped halfway is reported and can be finished', async (t) => {
    t.mock.method(Class, 'distinct', async () => [OLD]);
    const settings = stubSchool(t);
    settings.closedAcademicYears.push({ ...closedYear, clearingStartedAt: new Date() });
    stubTotals(t, { liveMarks: 5, savedMarks: 15, marksCount: 1 });

    const years = await listYears({ schoolId: SCHOOL });
    assert.equal(years.find((year) => year.academicYear === OLD).clearingUnfinished, true);

    const year = await clearYearDetails({ schoolId: SCHOOL, academicYear: OLD, confirmYear: OLD });
    assert.ok(year.clearedAt);
    assert.equal(year.clearingUnfinished, false);
});
