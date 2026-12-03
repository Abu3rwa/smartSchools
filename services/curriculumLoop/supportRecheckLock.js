import PracticeSession from '../../models/PracticeSession.js';

const toId = (value) => (value ? String(value) : '');

/**
 * A support-pack re-check stays closed until its practice is finished. The
 * practice's own completion record (a PracticeSession marked completed when
 * the question limit is reached) is the only key; nothing else unlocks it.
 */

export const supportPracticeIdFor = (assignment) => toId(assignment?.supportLink?.unlockAfter);

export const isSupportRecheckLocked = async ({
    schoolId,
    assignment,
    studentId,
    models = { PracticeSession }
}) => {
    const practiceId = supportPracticeIdFor(assignment);
    if (!practiceId) return false;
    const completed = await models.PracticeSession.exists({
        school: schoolId,
        assignment: practiceId,
        student: studentId,
        status: 'completed'
    });
    return !completed;
};

/**
 * Batch form for the student assignment list: one read for every re-check on
 * screen. Returns a map keyed by the re-check assignment id.
 */
export const loadSupportLocks = async ({
    schoolId,
    studentId,
    assignments = [],
    models = { PracticeSession }
}) => {
    const locks = new Map();
    const practiceIds = [];
    for (const assignment of assignments) {
        const practiceId = supportPracticeIdFor(assignment);
        if (practiceId) practiceIds.push(practiceId);
    }
    if (practiceIds.length === 0) return locks;

    const completed = await models.PracticeSession.find({
        school: schoolId,
        student: studentId,
        assignment: { $in: practiceIds },
        status: 'completed'
    }).select('assignment').lean();
    const completedIds = new Set(completed.map((session) => toId(session.assignment)));

    for (const assignment of assignments) {
        const practiceId = supportPracticeIdFor(assignment);
        if (!practiceId) continue;
        locks.set(toId(assignment._id), {
            locked: !completedIds.has(practiceId),
            practiceAssignmentId: practiceId
        });
    }
    return locks;
};

export default isSupportRecheckLocked;
