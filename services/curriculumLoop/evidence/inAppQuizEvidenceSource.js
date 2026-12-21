import { createEvidenceRow } from './evidenceRow.js';
import { deriveAssessmentKind, ASSESSMENT_KIND } from '../../../utils/assessmentKind.js';
import { evidenceModeForType, rowFlagsForMode } from './evidenceSettings.js';
import StandardAssignment from '../../../models/StandardAssignment.js';
import StandardQuestionPool from '../../../models/StandardQuestionPool.js';
import PracticeAttempt from '../../../models/PracticeAttempt.js';
import Standard from '../../../models/Standard.js';
import { ATTEMPT_SCORE_FIELDS, attemptEarnedScore } from '../../assessment/attemptScore.js';

const EVIDENCE_STATUSES = ['answered', 'pending_review'];

const toId = (value) => (value ? String(value) : '');

const text = (value) => String(value || '').trim();

const attemptDate = (attempt) =>
    new Date(attempt?.answeredAt || attempt?.createdAt || 0).getTime();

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

/**
 * In-app quiz evidence (D1). A General test is a `StandardAssignment` whose
 * questions live in one pool and each carry an optional standard (C2). Answers
 * are matched to the question they were served from by the saved `questionId`,
 * falling back to the question text for attempts written before that id existed.
 * Only questions tagged with a standard in this unit produce evidence, and each
 * test counts by its type's mode: year level, teaching status only, or not used
 * (D1).
 */
export const createInAppQuizEvidenceSource = ({
    models = { StandardAssignment, StandardQuestionPool, PracticeAttempt, Standard },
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

        const tests = assignments.filter((assignment) =>
            deriveKind(assignment, standardById.get(toId(assignment.standard))) === ASSESSMENT_KIND.GENERAL_TEST
        );
        if (tests.length === 0) return { rows: [], sources: [] };

        // A test counts by its gradebook category's mode. Year level makes a
        // summative row, teaching only makes a formative row that never reaches
        // the reported level, and an off type makes no row.
        const enabledTests = [];
        const flagsByAssignmentId = new Map();
        for (const assignment of tests) {
            const flags = rowFlagsForMode(evidenceModeForType(evidence, assignment.gradebookCategory));
            if (!flags.include) continue;
            enabledTests.push(assignment);
            flagsByAssignmentId.set(toId(assignment._id), flags);
        }
        if (enabledTests.length === 0) return { rows: [], sources: [] };

        const assignmentById = new Map(enabledTests.map((assignment) => [toId(assignment._id), assignment]));
        const assignmentIds = [...assignmentById.keys()];

        const pools = await models.StandardQuestionPool.find({
            school: schoolId,
            assignment: { $in: assignmentIds }
        })
            .select('_id assignment questions._id questions.standard questions.questionText questions.questionType questions.options questions.blanks questions.correctAnswer')
            .lean();

        // Resolve each pool question to a unit standard, by id (preferred) and by
        // its text for attempts that predate the saved question id.
        const standardByQuestionId = new Map();
        const standardByQuestionText = new Map();
        const detailsByQuestionId = new Map();
        const detailsByQuestionText = new Map();
        for (const pool of pools) {
            const assignmentId = toId(pool.assignment);
            if (!assignmentById.has(assignmentId)) continue;
            const questions = Array.isArray(pool.questions) ? pool.questions : [];
            questions.forEach((question, index) => {
                const standardId = toId(question?.standard);
                if (!standardIdSet.has(standardId)) return;
                const questionId = toId(question?._id);
                const questionText = text(question?.questionText);
                const details = {
                    questionText,
                    questionType: text(question?.questionType),
                    questionNumber: index + 1,
                    options: optionsOf(question?.options),
                    blanks: blanksOf(question?.blanks),
                    correctAnswer: text(question?.correctAnswer)
                };
                if (questionId) {
                    standardByQuestionId.set(`${assignmentId}:${questionId}`, standardId);
                    detailsByQuestionId.set(`${assignmentId}:${questionId}`, details);
                }
                if (questionText && !detailsByQuestionText.has(`${assignmentId}:${questionText}`)) {
                    standardByQuestionText.set(`${assignmentId}:${questionText}`, standardId);
                    detailsByQuestionText.set(`${assignmentId}:${questionText}`, details);
                }
            });
        }
        if (standardByQuestionId.size === 0 && standardByQuestionText.size === 0) {
            return { rows: [], sources: [] };
        }

        const attempts = await models.PracticeAttempt.find({
            school: schoolId,
            assignment: { $in: assignmentIds },
            student: { $in: [...studentIdSet] },
            status: { $in: EVIDENCE_STATUSES }
        })
            .select(`assignment student questionId questionText questionType options blanks studentAnswer correctAnswer teacherOverride answeredAt createdAt ${ATTEMPT_SCORE_FIELDS}`)
            .lean();

        // Latest answered attempt per pool question wins. Buckets are kept per
        // quiz so two different quizzes stay two occasions, each with its own
        // source row, instead of merging into one and misattributing a source.
        const latestByQuestion = new Map();
        for (const attempt of attempts) {
            const assignmentId = toId(attempt.assignment);
            if (!assignmentById.has(assignmentId)) continue;
            const studentId = toId(attempt.student);
            if (!studentIdSet.has(studentId)) continue;

            const questionId = toId(attempt.questionId);
            const key = questionId
                ? `${assignmentId}:${questionId}`
                : `${assignmentId}:${text(attempt.questionText)}`;
            const standardId = questionId && standardByQuestionId.has(key)
                ? standardByQuestionId.get(key)
                : standardByQuestionText.get(`${assignmentId}:${text(attempt.questionText)}`);
            if (!standardId) continue;

            const isCorrect = attemptVerdict(attempt);
            if (isCorrect === null) continue;

            const when = attemptDate(attempt);
            const questionKey = `${studentId}:${standardId}:${key}`;
            const existing = latestByQuestion.get(questionKey);
            if (!existing || when >= existing.when) {
                const details = (questionId && detailsByQuestionId.get(key))
                    || detailsByQuestionText.get(`${assignmentId}:${text(attempt.questionText)}`)
                    || {};
                latestByQuestion.set(questionKey, {
                    studentId,
                    standardId,
                    assignmentId,
                    questionKey: questionId || `text:${text(attempt.questionText)}`,
                    isCorrect,
                    earned: attemptEarnedScore(attempt) ?? (isCorrect ? 1 : 0),
                    chosenOption: chosenOption(attempt),
                    questionText: details.questionText || text(attempt.questionText),
                    questionType: details.questionType || text(attempt.questionType),
                    questionNumber: details.questionNumber || null,
                    options: details.options?.length ? details.options : optionsOf(attempt.options),
                    blanks: details.blanks?.length ? details.blanks : blanksOf(attempt.blanks),
                    correctAnswer: text(attempt.correctAnswer) || details.correctAnswer || '',
                    when
                });
            }
        }

        const buckets = new Map();
        for (const entry of latestByQuestion.values()) {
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
                questionText: entry.questionText,
                questionType: entry.questionType,
                questionNumber: entry.questionNumber,
                options: entry.options,
                blanks: entry.blanks,
                correctAnswer: entry.correctAnswer,
                earned: entry.earned,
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
            const earnedPoints = bucket.questions.reduce((sum, question) => sum + Number(question.earned || 0), 0);

            rows.push(createEvidenceRow({
                studentId: bucket.studentId,
                standardId: bucket.standardId,
                sourceType: 'in_app_quiz',
                sourceId: bucket.assignmentId,
                sourceTitle: String(assignment.title || ''),
                date,
                earned: earnedPoints,
                possible: bucket.questions.length,
                precision: 'question',
                category: assignment.gradebookCategory,
                purpose: flags.purpose,
                teachingOnly: flags.teachingOnly,
                scoredPoints: bucket.questions.length,
                questions: bucket.questions
            }));

            usedAssignments.set(bucket.assignmentId, assignment);
        }

        const sources = [...usedAssignments.values()].map((assignment) => ({
            sourceType: 'in_app_quiz',
            sourceId: toId(assignment._id),
            title: String(assignment.title || ''),
            date: assignment.assignedDate || assignment.createdAt || null
        }));

        return { rows, sources };
    };

    return { collect };
};

export const inAppQuizEvidenceSource = createInAppQuizEvidenceSource();

export default inAppQuizEvidenceSource;
