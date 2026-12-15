import { createEvidenceRow } from './evidenceRow.js';
import { deriveAssessmentKind, ASSESSMENT_KIND } from '../../../utils/assessmentKind.js';
import { evidenceModeForType, rowFlagsForMode } from './evidenceSettings.js';
import StandardAssignment from '../../../models/StandardAssignment.js';
import PracticeAttempt from '../../../models/PracticeAttempt.js';
import Standard from '../../../models/Standard.js';

const EVIDENCE_STATUSES = ['answered', 'pending_review'];

const toId = (value) => (value ? String(value) : '');
const text = (value) => String(value || '').trim();

const attemptWhen = (attempt) => new Date(attempt?.answeredAt || attempt?.createdAt || 0).getTime();

const attemptNumber = (attempt) => {
    const number = Number(attempt?.attemptNumber);
    return Number.isFinite(number) ? number : 0;
};

const attemptVerdict = (attempt) => {
    const override = attempt?.teacherOverride?.isCorrect;
    if (override !== null && override !== undefined) return Boolean(override);
    if (attempt?.isCorrect === null || attempt?.isCorrect === undefined) return null;
    return Boolean(attempt.isCorrect);
};

const chosenOption = (attempt) => {
    const answer = attempt?.studentAnswer;
    if (answer === null || answer === undefined) return null;
    const value = text(answer);
    return value ? value.slice(0, 200) : null;
};

const optionsOf = (options) => (Array.isArray(options) ? options : [])
    .map((option) => ({
        label: text(option?.label),
        text: text(option?.text)
    }))
    .filter((option) => option.label || option.text);

const blanksOf = (blanks) => (Array.isArray(blanks) ? blanks : [])
    .map((blank) => text(blank?.id))
    .filter(Boolean);

// A practice assignment counts by the kind the teacher gave it: homework and
// classwork follow their own type's mode. A plain practice session is always
// teaching status only, so practice can never set the reported level.
const modeForSession = (evidence, sessionType) => {
    const type = String(sessionType || '').trim().toLowerCase();
    if (type === 'homework') return evidenceModeForType(evidence, 'homework');
    if (type === 'classwork') return evidenceModeForType(evidence, 'classwork');
    return 'teaching_only';
};

/**
 * Standards practice evidence: a practice assignment is a `StandardAssignment`
 * whose student work is a set of `PracticeAttempt`s. Practice is an
 * improvement signal, so the first graded attempt for each question is the
 * evidence — a later repeat does not inflate it — and an attempt still waiting
 * for review has no verdict and is ignored. Each practice assignment follows
 * its session kind's mode (D1): year level, teaching status only, or not used.
 */
export const createStandardsPracticeEvidenceSource = ({
    models = { StandardAssignment, PracticeAttempt, Standard },
    deriveKind = deriveAssessmentKind
} = {}) => {
    const collect = async ({
        schoolId,
        classId,
        subjectId,
        academicYear,
        standardIds = [],
        studentIds = [],
        evidence = null
    }) => {
        const standardIdSet = new Set(standardIds.map(toId).filter(Boolean));
        const studentIdSet = new Set(studentIds.map(toId).filter(Boolean));
        if (standardIdSet.size === 0 || studentIdSet.size === 0) {
            return { rows: [], sources: [] };
        }

        const assignments = await models.StandardAssignment.find({
            school: schoolId,
            class: classId,
            subject: subjectId,
            academicYear
        })
            .select('_id standard title assignedDate createdAt gradebookCategory generalTest practiceConfig')
            .lean();
        if (assignments.length === 0) return { rows: [], sources: [] };

        const standardRefs = [...new Set(assignments.map((assignment) => toId(assignment.standard)).filter(Boolean))];
        const standardDocs = standardRefs.length
            ? await models.Standard.find({ _id: { $in: standardRefs }, school: schoolId })
                .select('_id category')
                .lean()
            : [];
        const standardById = new Map(standardDocs.map((doc) => [toId(doc._id), doc]));

        const practices = [];
        const flagsByAssignmentId = new Map();
        for (const assignment of assignments) {
            if (deriveKind(assignment, standardById.get(toId(assignment.standard))) !== ASSESSMENT_KIND.STANDARDS_PRACTICE) {
                continue;
            }
            const flags = rowFlagsForMode(modeForSession(evidence, assignment.practiceConfig?.sessionType));
            if (!flags.include) continue;
            practices.push(assignment);
            flagsByAssignmentId.set(toId(assignment._id), flags);
        }
        if (practices.length === 0) return { rows: [], sources: [] };

        const assignmentById = new Map(practices.map((assignment) => [toId(assignment._id), assignment]));

        const attempts = await models.PracticeAttempt.find({
            school: schoolId,
            assignment: { $in: [...assignmentById.keys()] },
            student: { $in: [...studentIdSet] },
            status: { $in: EVIDENCE_STATUSES }
        })
            .select('assignment student standard questionId questionText questionType options blanks studentAnswer correctAnswer isCorrect teacherOverride attemptNumber answeredAt createdAt')
            .lean();

        const firstByQuestion = new Map();
        for (const attempt of attempts) {
            const assignmentId = toId(attempt.assignment);
            const assignment = assignmentById.get(assignmentId);
            if (!assignment) continue;

            const studentId = toId(attempt.student);
            if (!studentIdSet.has(studentId)) continue;

            // The attempt's own standard is the evidence tag; a legacy attempt
            // without one falls back to the assignment's standard. A tag outside
            // this unit is ignored.
            const standardId = toId(attempt.standard) || toId(assignment.standard);
            if (!standardIdSet.has(standardId)) continue;

            const isCorrect = attemptVerdict(attempt);
            if (isCorrect === null) continue;

            const questionId = toId(attempt.questionId);
            const questionText = text(attempt.questionText);
            if (!questionId && !questionText) continue;

            const questionKey = questionId || `text:${questionText}`;
            const key = `${studentId}:${standardId}:${assignmentId}:${questionKey}`;
            const when = attemptWhen(attempt);
            const number = attemptNumber(attempt);
            const existing = firstByQuestion.get(key);
            if (
                !existing ||
                when < existing.when ||
                (when === existing.when && number < existing.number)
            ) {
                firstByQuestion.set(key, {
                    studentId,
                    standardId,
                    assignmentId,
                    questionKey,
                    isCorrect,
                    chosenOption: chosenOption(attempt),
                    correctAnswer: text(attempt.correctAnswer),
                    questionText,
                    questionType: text(attempt.questionType),
                    options: optionsOf(attempt.options),
                    blanks: blanksOf(attempt.blanks),
                    when,
                    number
                });
            }
        }

        const buckets = new Map();
        for (const entry of firstByQuestion.values()) {
            const bucketKey = `${entry.studentId}:${entry.standardId}:${entry.assignmentId}`;
            if (!buckets.has(bucketKey)) {
                buckets.set(bucketKey, {
                    studentId: entry.studentId,
                    standardId: entry.standardId,
                    assignmentId: entry.assignmentId,
                    questions: [],
                    when: 0
                });
            }
            const bucket = buckets.get(bucketKey);
            bucket.questions.push({
                questionKey: entry.questionKey,
                isCorrect: entry.isCorrect,
                chosenOption: entry.chosenOption,
                correctAnswer: entry.correctAnswer,
                questionText: entry.questionText,
                questionType: entry.questionType,
                options: entry.options,
                blanks: entry.blanks,
                earned: entry.isCorrect ? 1 : 0,
                possible: 1
            });
            if (entry.when > bucket.when) bucket.when = entry.when;
        }

        const rows = [];
        const usedAssignments = new Map();

        for (const bucket of buckets.values()) {
            const assignment = assignmentById.get(bucket.assignmentId);
            const flags = flagsByAssignmentId.get(bucket.assignmentId);
            if (!assignment || !flags) continue;

            const date = bucket.when ? new Date(bucket.when) : new Date();
            const correct = bucket.questions.filter((question) => question.isCorrect).length;

            rows.push(createEvidenceRow({
                studentId: bucket.studentId,
                standardId: bucket.standardId,
                sourceType: 'standards_practice',
                sourceId: bucket.assignmentId,
                sourceTitle: String(assignment.title || ''),
                date,
                earned: correct,
                possible: bucket.questions.length,
                precision: 'question',
                purpose: flags.purpose,
                teachingOnly: flags.teachingOnly,
                scoredPoints: bucket.questions.length,
                questions: bucket.questions
            }));

            usedAssignments.set(bucket.assignmentId, assignment);
        }

        const sources = [...usedAssignments.values()].map((assignment) => ({
            sourceType: 'standards_practice',
            sourceId: toId(assignment._id),
            title: String(assignment.title || ''),
            date: assignment.assignedDate || assignment.createdAt || null
        }));

        return { rows, sources };
    };

    return { collect };
};

export const standardsPracticeEvidenceSource = createStandardsPracticeEvidenceSource();

export default standardsPracticeEvidenceSource;
