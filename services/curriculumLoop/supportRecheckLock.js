import PracticeSession from '../../models/PracticeSession.js';
import StandardAssignment from '../../models/StandardAssignment.js';
import { isWithinAvailability } from '../../utils/practiceAvailability.js';

const toId = (value) => (value ? String(value?._id || value) : '');

/**
 * A support-pack re-check stays closed until its practice is finished. The
 * practice's own completion record (a PracticeSession marked completed when
 * the question limit is reached) is the only key; nothing else unlocks it.
 */

export const supportPracticeIdFor = (assignment) => toId(assignment?.supportLink?.unlockAfter);

// An empty students list means the whole class.
const isStudentOnPractice = (practice, student) => {
    const named = Array.isArray(practice.students) ? practice.students : [];
    if (named.length > 0) return named.some((id) => toId(id) === toId(student));
    const classId = toId(student?.currentClass);
    return Boolean(classId) && classId === toId(practice.class);
};

const canOpenPractice = (practice, student) => Boolean(
    practice?.isActive
    && practice.questionWorkflow?.status === 'published'
    && isWithinAvailability(practice.practiceConfig?.availability)
    && isStudentOnPractice(practice, student)
);

/** What the student is told about the practice. Never questions or answers. */
const describePractice = ({ practice, session, student }) => {
    const questionsTotal = Number(practice?.practiceConfig?.questionLimit) || null;
    const answered = Number(session?.questionsAnswered) || 0;
    return {
        title: practice?.title || '',
        questionsDone: questionsTotal ? Math.min(answered, questionsTotal) : answered,
        questionsTotal,
        canOpen: canOpenPractice(practice, student)
    };
};

/**
 * The lock of every re-check on the page, keyed by the re-check assignment id.
 * One read of the sessions, and one of the practices that are still unfinished.
 * Used by both the assignment list and the question request, so a student is
 * told the same thing in both places.
 */
export const loadSupportLocks = async ({
    schoolId,
    student,
    assignments = [],
    models = { PracticeSession, StandardAssignment }
}) => {
    const locks = new Map();
    const linked = assignments
        .map((assignment) => ({ id: toId(assignment), practiceId: supportPracticeIdFor(assignment) }))
        .filter(({ practiceId }) => practiceId);
    if (linked.length === 0) return locks;

    const practiceIds = [...new Set(linked.map(({ practiceId }) => practiceId))];
    const sessions = await models.PracticeSession.find({
        school: schoolId,
        student: student._id,
        assignment: { $in: practiceIds },
        status: { $in: ['completed', 'active'] }
    }).select('assignment status questionsAnswered').sort({ createdAt: -1 }).lean();

    const completedIds = new Set();
    const activeSessions = new Map();
    for (const session of sessions) {
        const practiceId = toId(session.assignment);
        if (session.status === 'completed') completedIds.add(practiceId);
        else if (!activeSessions.has(practiceId)) activeSessions.set(practiceId, session);
    }

    const lockedPracticeIds = practiceIds.filter((practiceId) => !completedIds.has(practiceId));
    const practices = lockedPracticeIds.length === 0 ? [] : await models.StandardAssignment.find({
        _id: { $in: lockedPracticeIds },
        school: schoolId
    }).select(
        'title isActive class students questionWorkflow.status practiceConfig.questionLimit practiceConfig.availability'
    ).lean();
    const practicesById = new Map(practices.map((practice) => [toId(practice), practice]));

    for (const { id, practiceId } of linked) {
        const locked = !completedIds.has(practiceId);
        locks.set(id, {
            locked,
            practiceAssignmentId: practiceId,
            ...(locked ? {
                practice: describePractice({
                    practice: practicesById.get(practiceId),
                    session: activeSessions.get(practiceId),
                    student
                })
            } : {})
        });
    }
    return locks;
};

export default loadSupportLocks;
