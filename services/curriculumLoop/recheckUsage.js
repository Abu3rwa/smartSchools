import ReteachCycle from '../../models/ReteachCycle.js';
import StandardAssignment from '../../models/StandardAssignment.js';

const toId = (value) => (value ? String(value) : '');

/** The school's limit of report quizzes for one student on one skill; 0 when there is none. */
export const recheckLimitOf = (policy) => {
    const limit = Number(policy?.reassessment?.maxPerStandard);
    return Number.isFinite(limit) && limit > 0 ? limit : 0;
};

/**
 * How many report quizzes each student was given on these skills this year.
 * `used` answers for one student, `entries` lists everyone who had one. Undone
 * rounds, and quizzes that were taken back, do not count.
 */
export const loadRecheckUsage = async ({
    schoolId, classId, subjectId, academicYear, standardIds = null, models = { ReteachCycle, StandardAssignment }
}) => {
    const rounds = await models.ReteachCycle.find({
        school: schoolId,
        class: classId,
        subject: subjectId,
        academicYear: String(academicYear || ''),
        ...(standardIds ? { standard: { $in: standardIds } } : {}),
        status: { $ne: 'undone' },
        'actions.type': 'recheck'
    }).select('standard students actions').lean();

    const sent = rounds.flatMap((round) => (round.actions || [])
        .filter((action) => action.type === 'recheck')
        .map((action) => ({ round, quizId: toId(action.refId) })));
    const quizzes = sent.length > 0
        ? await models.StandardAssignment.find({
            _id: { $in: sent.map(({ quizId }) => quizId) }, school: schoolId, isActive: true
        }).select('students').lean()
        : [];
    const quizById = new Map(quizzes.map((quiz) => [toId(quiz._id), quiz]));

    const quizIdsOf = new Map();
    for (const { round, quizId } of sent) {
        const quiz = quizById.get(quizId);
        if (!quiz) continue;
        for (const student of quiz.students?.length > 0 ? quiz.students : round.students || []) {
            const key = `${toId(round.standard)}:${toId(student)}`;
            quizIdsOf.set(key, (quizIdsOf.get(key) || new Set()).add(quizId));
        }
    }
    return {
        used: (standardId, studentId) => quizIdsOf.get(`${toId(standardId)}:${toId(studentId)}`)?.size || 0,
        entries: [...quizIdsOf].map(([key, quizIds]) => {
            const [standardId, studentId] = key.split(':');
            return { standardId, studentId, used: quizIds.size };
        })
    };
};

/** Which of these students may not get another report quiz on this skill. */
export const findStudentsAtLimit = async ({ policy, studentIds, standardId, ...scope }) => {
    const limit = recheckLimitOf(policy);
    if (limit === 0 || studentIds.length === 0) return [];
    const { used } = await loadRecheckUsage({ ...scope, standardIds: [standardId] });
    return studentIds.map(toId).filter((studentId) => used(standardId, studentId) >= limit);
};
