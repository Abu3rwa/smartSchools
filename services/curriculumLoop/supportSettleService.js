import { RETEACH_CLOSED_REASONS } from '../../constants/curriculumLoop.js';
import ReteachCycle from '../../models/ReteachCycle.js';
import School from '../../models/School.js';
import StandardAssignment from '../../models/StandardAssignment.js';
import logger from '../../utils/logger.js';
import { getEffectiveAssessmentPolicy } from '../academicExcellenceSettingsService.js';
import { doneChanges, doneStudentIds } from './decisions/supportOutcome.js';
import { collectUnitEvidence } from './evidence/collectUnitEvidence.js';
import { classLevelsCache, teacherSummaryCache } from './teacherSummaryCache.js';

const toId = (value) => (value ? String(value?._id || value) : '');

const isOpen = (cycle) => cycle.status === 'open';
const hasPassed = (cycle) => cycle.status === 'closed' && cycle.closedReason === RETEACH_CLOSED_REASONS.PASSED;

/** Closes support by itself once a result that counts on the report card says so. */
export const createSupportSettleService = ({
    models = { ReteachCycle, School, StandardAssignment },
    evidenceLoader = collectUnitEvidence,
    policyLoader = getEffectiveAssessmentPolicy,
    summaryCaches = [teacherSummaryCache, classLevelsCache],
    log = logger
} = {}) => {
    const readRound = ({ schoolId, roundId }) => models.ReteachCycle.findOne({ _id: roundId, school: schoolId }).lean();

    const loadChanges = async ({ cycle, school }) => {
        const schoolId = cycle.school;
        const studentIds = [...new Set([...(cycle.students || []).map(toId), ...doneStudentIds(cycle)])];
        const [evidence, policy] = await Promise.all([
            evidenceLoader({
                schoolId,
                classId: toId(cycle.class),
                subjectId: toId(cycle.subject),
                academicYear: String(cycle.academicYear || ''),
                unit: { unitKey: cycle.unitKey, items: [{ standards: [{ standardId: toId(cycle.standard) }] }] },
                school: school || await models.School.findById(schoolId).lean(),
                studentIds
            }),
            policyLoader(schoolId)
        ]);
        return doneChanges({ cycle, evidenceRows: evidence.rows, policy });
    };

    const inNewerRound = async ({ cycle, studentIds }) => {
        const newer = await models.ReteachCycle.find({
            school: cycle.school,
            class: cycle.class,
            subject: cycle.subject,
            academicYear: cycle.academicYear,
            standard: cycle.standard,
            status: { $ne: 'undone' },
            createdAt: { $gt: cycle.createdAt },
            students: { $in: studentIds }
        }).select('students').lean();
        const elsewhere = new Set(newer.flatMap((round) => (round.students || []).map(toId)));
        return studentIds.filter((studentId) => elsewhere.has(studentId));
    };

    // A corrected mark took a pass away. The round opens again for students who
    // are not already being helped in a newer one.
    const reopen = async ({ cycle, scope, studentIds }) => {
        const moved = await inNewerRound({ cycle, studentIds });
        if (moved.length === studentIds.length) return false;
        const { modifiedCount } = await models.ReteachCycle.updateOne(
            { ...scope, status: 'closed', closedReason: RETEACH_CLOSED_REASONS.PASSED },
            {
                $set: { status: 'open', closedReason: null },
                ...(moved.length > 0 ? { $pull: { students: { $in: moved } } } : {})
            }
        );
        return modifiedCount > 0;
    };

    // Read again after our own change, so of two students who finish together
    // the later one always sees both.
    const closeWhenAllDone = async ({ scope }) => {
        const round = await models.ReteachCycle.findOne(scope).lean();
        const done = doneStudentIds(round);
        const students = round.students || [];
        if (!isOpen(round) || students.length === 0 || !students.every((student) => done.has(toId(student)))) return false;
        const { modifiedCount } = await models.ReteachCycle.updateOne(
            { ...scope, status: 'open', students: { $size: students.length } },
            { $set: { status: 'closed', closedReason: RETEACH_CLOSED_REASONS.PASSED } }
        );
        return modifiedCount > 0;
    };

    /**
     * Marks newly Done students, takes back a pass whose mark was corrected, and
     * closes the round when every student is Done. Safe to repeat.
     */
    const settleRound = async ({ schoolId, roundId, school = null }) => {
        const cycle = await readRound({ schoolId, roundId });
        if (!cycle || !(isOpen(cycle) || hasPassed(cycle))) return null;

        const scope = { _id: cycle._id, school: cycle.school };
        const { added, removed } = await loadChanges({ cycle, school });
        if (removed.length > 0) {
            await models.ReteachCycle.updateOne(scope, { $pull: { completed: { student: { $in: removed } } } });
        }
        // A closed round only takes back a student it already had as Done.
        const accepted = isOpen(cycle) ? added : added.filter((entry) => removed.includes(entry.student));
        for (const entry of accepted) {
            await models.ReteachCycle.updateOne(
                { ...scope, students: entry.student, 'completed.student': { $ne: entry.student } },
                { $push: { completed: entry } }
            );
        }

        const doneNow = new Set(accepted.map((entry) => entry.student));
        const noLongerDone = removed.filter((studentId) => !doneNow.has(studentId));
        const reopened = hasPassed(cycle) && noLongerDone.length > 0
            && await reopen({ cycle, scope, studentIds: noLongerDone });
        const closed = isOpen(cycle) && await closeWhenAllDone({ scope });
        return { doneStudentIds: [...doneNow], noLongerDoneStudentIds: noLongerDone, closed, reopened };
    };

    const forgetSummaries = ({ schoolId, userIds }) => {
        for (const userId of new Set(userIds.map(toId).filter(Boolean))) {
            for (const cache of summaryCaches) cache.clear({ schoolId, user: { _id: userId } });
        }
    };

    // A result is already saved when this runs, so a problem here is only logged.
    const settleQuietly = async ({ schoolId, school, actorId, details, findRounds }) => {
        try {
            const rounds = await findRounds();
            for (const round of rounds) await settleRound({ schoolId, roundId: round._id, school });
            if (rounds.length > 0) forgetSummaries({ schoolId, userIds: [actorId, ...rounds.map((round) => round.createdBy)] });
        } catch (error) {
            log.error('support_round_settle_failed', { ...details, error: error?.message || String(error) });
        }
    };

    /** After a quiz was handed in, marked or released. Only quizzes of a support round do anything. */
    const settleAfterQuiz = ({ schoolId, school = null, assignmentId, actorId = null }) => settleQuietly({
        schoolId,
        school,
        actorId,
        details: { assignmentId: toId(assignmentId) },
        findRounds: async () => {
            const quiz = await models.StandardAssignment.findOne({ _id: assignmentId, school: schoolId })
                .select('supportLink').lean();
            const roundId = quiz?.supportLink?.reteachCycle;
            return roundId
                ? models.ReteachCycle.find({ _id: roundId, school: schoolId }).select('createdBy').lean()
                : [];
        }
    });

    /** After a teacher's own score, which has no quiz to point at the round. */
    const settleAfterTeacherCheck = ({ schoolId, school = null, actorId = null, studentId, standardId, ...scope }) => settleQuietly({
        schoolId,
        school,
        actorId,
        details: { studentId: toId(studentId), standardId: toId(standardId) },
        findRounds: () => models.ReteachCycle.find({
            school: schoolId,
            class: scope.classId,
            subject: scope.subjectId,
            academicYear: scope.academicYear,
            standard: standardId,
            $or: [
                { status: 'open', students: studentId },
                { status: 'closed', closedReason: RETEACH_CLOSED_REASONS.PASSED, 'completed.student': studentId }
            ]
        }).select('createdBy').lean()
    });

    return { settleRound, settleAfterQuiz, settleAfterTeacherCheck };
};

export const supportSettleService = createSupportSettleService();

export default supportSettleService;
