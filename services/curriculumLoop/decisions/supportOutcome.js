/**
 * Honest outcome for one supported student (D10). Pure: the caller supplies
 * the cycle, its students' cells and the evidence rows, so the same rule
 * serves listCycles, getCycle and the tests.
 */

export const SUPPORT_OUTCOMES = Object.freeze({
    MET_AFTER_SUPPORT: 'met_after_support',
    STILL_NOT_YET: 'still_not_yet',
    PRACTICE_NOT_DONE: 'practice_not_done',
    NO_NEW_EVIDENCE: 'no_new_evidence'
});

const toId = (value) => (value ? String(value) : '');

const dateValue = (value) => {
    const date = value ? new Date(value) : null;
    return date && !Number.isNaN(date.getTime()) ? date : null;
};

/**
 * Priority order matters: evidence recorded after the cycle started decides
 * the outcome. With no new evidence, an unfinished practice is reported
 * before "no new answers", because the student still owes that step.
 */
export const studentSupportOutcome = ({
    level,
    newEvidenceCount,
    practiceRequired = false,
    practiceDone = false
}) => {
    if (Number(newEvidenceCount) > 0) {
        return level === 'met'
            ? SUPPORT_OUTCOMES.MET_AFTER_SUPPORT
            : SUPPORT_OUTCOMES.STILL_NOT_YET;
    }
    if (practiceRequired && !practiceDone) {
        return SUPPORT_OUTCOMES.PRACTICE_NOT_DONE;
    }
    return SUPPORT_OUTCOMES.NO_NEW_EVIDENCE;
};

const countOutcomes = (students) => {
    const tally = (outcome) => students.filter((student) => student.outcome === outcome).length;
    return {
        supported: students.length,
        metAfterSupport: tally(SUPPORT_OUTCOMES.MET_AFTER_SUPPORT),
        stillNotYet: tally(SUPPORT_OUTCOMES.STILL_NOT_YET),
        practiceNotDone: tally(SUPPORT_OUTCOMES.PRACTICE_NOT_DONE),
        noNewEvidence: tally(SUPPORT_OUTCOMES.NO_NEW_EVIDENCE)
    };
};

const cellFor = (cells, studentId, standardId) => (Array.isArray(cells) ? cells : [])
    .find((cell) => (
        toId(cell?.studentId) === studentId
        && (!standardId || toId(cell?.standardId) === standardId)
    ));

// Practice is the corrective step, not proof: answers from a practice set
// never count as new evidence for the outcome (only a re-check or another
// real assessment does).
const isPracticeRow = (row, practiceAssignmentIds) => (
    row?.sourceType === 'standards_practice'
    || practiceAssignmentIds.has(toId(row?.sourceId))
);

const countNewEvidence = (evidenceRows, studentId, standardId, startedAt, practiceAssignmentIds = new Set()) => (
    Array.isArray(evidenceRows) ? evidenceRows : []
).filter((row) => {
    if (toId(row?.studentId) !== studentId) return false;
    if (standardId && toId(row?.standardId) !== standardId) return false;
    if (isPracticeRow(row, practiceAssignmentIds)) return false;
    const at = dateValue(row?.date);
    // Without a recorded start time there is no honest "after"; such rows
    // never count as improvement.
    return Boolean(at && startedAt && at > startedAt);
}).length;

export const buildCycleOutcomes = ({
    cycle = {},
    cells = [],
    evidenceRows = [],
    practiceRequired = false,
    practiceDoneStudentIds = new Set(),
    recheckSubmittedStudentIds = new Set()
} = {}) => {
    const standardId = toId(cycle.standard);
    const startedAt = dateValue(cycle.baseline?.at) || dateValue(cycle.createdAt);
    const studentIds = (Array.isArray(cycle.students) ? cycle.students : []).map(toId);
    const practiceAssignmentIds = new Set((Array.isArray(cycle.actions) ? cycle.actions : [])
        .filter((action) => action?.type === 'practice')
        .map((action) => toId(action.refId))
        .filter(Boolean));

    const students = studentIds.map((studentId) => {
        const cell = cellFor(cells, studentId, standardId);
        const level = cell?.level || 'no_evidence';
        const newEvidenceCount = countNewEvidence(evidenceRows, studentId, standardId, startedAt, practiceAssignmentIds);
        const outcome = studentSupportOutcome({
            level,
            newEvidenceCount,
            practiceRequired,
            practiceDone: practiceDoneStudentIds.has(studentId)
        });
        return {
            studentId,
            level,
            newEvidenceCount,
            outcome,
            recheckSubmitted: recheckSubmittedStudentIds.has(studentId)
        };
    });

    // "Ready to close" is a suggestion only; the teacher closes the cycle.
    // A submitted re-check is not enough on its own: a failed re-check leaves
    // the student still not yet, so the round is not ready to close.
    const readyToClose = cycle.status === 'open'
        && students.length > 0
        && students.every((student) => student.outcome === SUPPORT_OUTCOMES.MET_AFTER_SUPPORT);

    return {
        students,
        counts: countOutcomes(students),
        readyToClose
    };
};
