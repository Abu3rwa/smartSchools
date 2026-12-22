import mongoose from 'mongoose';
import Grade from '../../models/Grade.js';
import StandardsGradebookEntry from '../../models/StandardsGradebookEntry.js';
import Student from '../../models/Student.js';
import YearChangeRun from '../../models/YearChangeRun.js';
import { buildClassMoveUpdate, buildHistoryEntry } from '../studentEnrollmentService.js';

const toId = (value) => (value ? String(value._id ?? value) : '');

const placementOf = (student) => ({
    currentClass: student.currentClass || null,
    academicYear: student.academicYear,
    department: student.department || null,
    status: student.status
});

const plannedMove = ({ row, toAcademicYear }) => ({
    student: row.student._id,
    action: row.action,
    before: { ...placementOf(row.student), enrolledClasses: row.student.enrolledClasses || [] },
    after: row.action === 'graduate'
        ? { ...placementOf(row.student), academicYear: toAcademicYear, status: 'graduated' }
        : {
            currentClass: row.toClass._id,
            academicYear: toAcademicYear,
            department: row.toClass.department || row.student.department || null,
            status: 'active'
        },
    state: 'planned'
});

const buildUpdate = async ({ schoolId, row, toAcademicYear, movedAt }) => {
    if (row.action !== 'graduate') {
        return buildClassMoveUpdate({ schoolId, student: row.student, toClass: row.toClass, leftAt: movedAt });
    }
    return {
        $set: { status: 'graduated', academicYear: toAcademicYear },
        $push: { classEnrollmentHistory: { $each: [buildHistoryEntry(row.student, movedAt)], $position: 0 } }
    };
};

// Only touch a student who is still exactly where the plan or the run left them.
const stillAt = ({ schoolId, studentId, place }) => ({
    _id: studentId,
    school: schoolId,
    currentClass: place.currentClass || null,
    academicYear: place.academicYear,
    status: place.status
});

const setMoveState = (runId, studentId, state) => YearChangeRun.updateOne(
    { _id: runId, 'moves.student': studentId },
    { $set: { 'moves.$.state': state } }
);

/** Moves the planned students and records where each one was, for undo. */
export const runPromotionPlan = async ({ schoolId, userId, plan }) => {
    const { fromAcademicYear, toAcademicYear } = plan;
    const moving = plan.rows.filter((row) => row.action !== 'stay');
    const result = {
        scope: plan.scope,
        candidateCount: plan.rows.length,
        promoted: 0,
        retained: 0,
        graduated: 0,
        skipped: plan.rows.length - moving.length,
        failed: [],
        runId: null
    };
    if (moving.length === 0) return result;

    const movedAt = new Date();
    const run = await YearChangeRun.create({
        school: schoolId,
        fromAcademicYear,
        toAcademicYear,
        startedBy: userId,
        movedAt,
        moves: moving.map((row) => plannedMove({ row, toAcademicYear }))
    });
    result.runId = toId(run);

    const counter = { promote: 'promoted', retain: 'retained', graduate: 'graduated' };
    for (const row of moving) {
        const update = await buildUpdate({ schoolId, row, toAcademicYear, movedAt });
        const { modifiedCount } = await Student.updateOne(
            stillAt({ schoolId, studentId: row.student._id, place: placementOf(row.student) }),
            update
        );
        if (modifiedCount > 0) {
            result[counter[row.action]] += 1;
            await setMoveState(run._id, row.student._id, 'moved');
        } else {
            result.skipped += 1;
            result.failed.push({ studentId: toId(row.student), reason: 'changed_meanwhile' });
            await setMoveState(run._id, row.student._id, 'not_moved');
        }
    }
    return result;
};

export const describeLatestRun = async ({ schoolId }) => {
    const run = await YearChangeRun.findOne({ school: schoolId }).sort({ createdAt: -1 }).lean();
    if (!run) return null;
    return {
        id: toId(run),
        fromAcademicYear: run.fromAcademicYear,
        toAcademicYear: run.toAcademicYear,
        movedAt: run.movedAt,
        undoneAt: run.undoneAt,
        moved: run.moves.filter((move) => move.state !== 'not_moved').length
    };
};

const hasWorkInClass = async ({ schoolId, studentId, classId }) => {
    const filter = { school: schoolId, student: studentId, class: classId };
    return Boolean(await Grade.exists(filter)) || Boolean(await StandardsGradebookEntry.exists(filter));
};

/**
 * Puts students back where a run found them. Anyone who has moved again, or
 * already has marks in the new class, is left alone and reported.
 */
export const undoPromotionRun = async ({ schoolId, runId, userId }) => {
    const run = mongoose.isValidObjectId(runId)
        ? await YearChangeRun.findOne({ _id: runId, school: schoolId }).lean()
        : null;
    if (!run) throw Object.assign(new Error('That promotion was not found'), { statusCode: 404 });

    const kept = [];
    let restored = 0;
    // A run that stopped halfway leaves moves marked "planned" that may have been made.
    for (const move of run.moves.filter((row) => ['moved', 'planned'].includes(row.state))) {
        const studentId = toId(move.student);
        if (move.action !== 'graduate' && await hasWorkInClass({
            schoolId,
            studentId: move.student,
            classId: move.after.currentClass
        })) {
            kept.push({ studentId, reason: 'has_marks' });
            continue;
        }
        const { modifiedCount } = await Student.updateOne(
            stillAt({ schoolId, studentId: move.student, place: move.after }),
            { $set: move.before, $pull: { classEnrollmentHistory: { leftAt: run.movedAt } } }
        );
        if (modifiedCount > 0) {
            restored += 1;
            await setMoveState(run._id, move.student, 'undone');
        } else if (move.state === 'moved') {
            kept.push({ studentId, reason: 'changed_since' });
        }
    }

    await YearChangeRun.updateOne({ _id: run._id, school: schoolId }, { $set: { undoneAt: new Date(), undoneBy: userId } });
    const names = new Map((await Student.find({ school: schoolId, _id: { $in: kept.map((row) => row.studentId) } })
        .select('firstName lastName').lean())
        .map((row) => [toId(row), [row.firstName, row.lastName].filter(Boolean).join(' ')]));
    return { restored, kept: kept.map((row) => ({ ...row, name: names.get(row.studentId) || '' })) };
};
