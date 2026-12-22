// When the questions of a standards assignment are open to students. Practice
// belongs to the teacher who gives it; an assessment keeps its approval step.

const isPractice = (sessionType) => sessionType !== 'assessment';

const sessionTypeOf = (assignment) => assignment?.practiceConfig?.sessionType || 'practice';

/** Questions the teacher wrote or imported need no second approval, except in an assessment. */
export const opensWhenCreated = ({ sessionType, generalTest = false, hasTeacherQuestions = false }) => (
    hasTeacherQuestions && (generalTest || isPractice(sessionType))
);

/** Families hear about a practice when it opens, not while nobody can open it. */
export const notifiesWhenCreated = ({ sessionType, opens }) => opens || !isPractice(sessionType);

/** A teacher may open their own practice; assessments stay with the school's approvers. */
export const canOpenOwnPractice = ({ user, assignment, ownsAssignment }) => (
    user?.role === 'teacher' && ownsAssignment && isPractice(sessionTypeOf(assignment))
);

/** Correcting a question in an open practice must not lock students out of it. */
export const staysOpenAfterEdit = ({ assignment, pool }) => (
    pool?.status === 'published' && isPractice(sessionTypeOf(assignment))
);
