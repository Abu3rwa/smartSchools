import { computePercent, createEvidenceRow } from './evidenceRow.js';
import { evidenceModeForType, rowFlagsForMode } from './evidenceSettings.js';
import { gradeTypeCategoryFromAssignmentKey } from '../../../utils/assignmentGradeCategory.js';
import Assignment from '../../../models/Assignment.js';
import GoogleFormSubmission from '../../../models/GoogleFormSubmission.js';
import GoogleFormQuestionStandard from '../../../models/GoogleFormQuestionStandard.js';
import GoogleFormGrading from '../../../models/GoogleFormGrading.js';

const toId = (value) => (value ? String(value) : '');
const toNumber = (value) => {
    if (value === null || value === undefined || value === '') return null;
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
};

const questionKey = (assignmentId, questionId) => `${assignmentId}:${questionId}`;

const correctAnswerText = (question) => {
    const raw = question?.correctAnswer ?? question?.answerKey;
    const values = Array.isArray(raw) ? raw : [raw];
    const text = values
        .map((value) => String(value ?? '').trim())
        .filter(Boolean)
        .join(' | ');
    return text ? text.slice(0, 500) : '';
};

const answerText = (answer) => {
    const values = Array.isArray(answer?.values) ? answer.values : [];
    const text = values.map((value) => String(value ?? '').trim()).filter(Boolean).join(' | ');
    return text ? text.slice(0, 200) : null;
};

// Stored metadata is not guaranteed to keep the choice list, but when it does
// the item panel can label an option breakdown; accept strings or objects.
const questionOptions = (question) => {
    const raw = Array.isArray(question?.options) ? question.options : [];
    return raw
        .map((option) => {
            if (typeof option === 'string') return { label: '', text: option.trim() };
            return {
                label: String(option?.label || '').trim(),
                text: String(option?.text || option?.value || '').trim()
            };
        })
        .filter((option) => option.label || option.text);
};

/**
 * Google Forms evidence: a quiz form's per-answer grades are summed per tagged
 * standard. A wrong objective answer counts as zero and an approved short
 * answer counts its approved score; an ungraded answer never becomes a zero,
 * and an untagged question is ignored.
 */
export const createGoogleFormEvidenceSource = ({
    models = { Assignment, GoogleFormSubmission, GoogleFormQuestionStandard, GoogleFormGrading }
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

        // A form can be its own `google_form` assignment or attached to another
        // type; each follows the mode of the gradebook category it belongs to
        // (D1), so a form on a homework assignment obeys the homework mode.
        const assignmentMatches = await models.Assignment.find({
            school: schoolId,
            class: classId,
            subject: subjectId,
            academicYear,
            status: { $ne: 'draft' },
            $or: [
                { assignmentTypeKey: 'google_form' },
                { 'metadata.googleForm.formId': { $exists: true, $ne: '' } }
            ]
        })
            .select('_id title assignedDate dueDate assignmentTypeKey metadata.googleForm.questions')
            .lean();
        // Each form records a row flagged by its type's mode: year level makes
        // a summative row, teaching only a formative row that never reaches the
        // reported level, and an off type makes no row at all.
        const assignments = [];
        const flagsByAssignmentId = new Map();
        for (const assignment of assignmentMatches) {
            const category = gradeTypeCategoryFromAssignmentKey(assignment.assignmentTypeKey).category;
            const flags = rowFlagsForMode(evidenceModeForType(evidence, category));
            if (!flags.include) continue;
            assignments.push(assignment);
            flagsByAssignmentId.set(toId(assignment._id), flags);
        }
        if (assignments.length === 0) return { rows: [], sources: [] };

        const assignmentIds = assignments.map((assignment) => assignment._id);
        const tags = await models.GoogleFormQuestionStandard.find({
            school: schoolId,
            assignment: { $in: assignmentIds },
            standard: { $in: [...standardIdSet] }
        })
            .select('assignment questionId standard')
            .lean();
        if (tags.length === 0) return { rows: [], sources: [] };

        const standardByQuestion = new Map();
        for (const tag of tags) {
            const standardId = toId(tag.standard);
            if (!standardIdSet.has(standardId)) continue;
            standardByQuestion.set(
                questionKey(toId(tag.assignment), String(tag.questionId)),
                standardId
            );
        }

        const [submissions, gradings] = await Promise.all([
            models.GoogleFormSubmission.find({
                school: schoolId,
                assignment: { $in: assignmentIds },
                student: { $in: [...studentIdSet] }
            })
                .select('assignment student submittedAt answers')
                .lean(),
            // Only teacher-approved short answers count; a suggestion or a
            // stale grading is not a mark yet.
            models.GoogleFormGrading.find({
                school: schoolId,
                assignment: { $in: assignmentIds },
                student: { $in: [...studentIdSet] },
                status: 'approved'
            })
                .select('assignment student questions.questionId questions.approvedScore questions.maxPoints')
                .lean()
        ]);
        if (submissions.length === 0) return { rows: [], sources: [] };

        const approvedScores = new Map();
        for (const grading of gradings) {
            const gradingKey = `${toId(grading.assignment)}:${toId(grading.student)}`;
            const gradingQuestions = Array.isArray(grading.questions) ? grading.questions : [];
            for (const gradingQuestion of gradingQuestions) {
                const approvedScore = toNumber(gradingQuestion?.approvedScore);
                if (approvedScore === null) continue;
                approvedScores.set(
                    `${gradingKey}:${String(gradingQuestion?.questionId || '')}`,
                    approvedScore
                );
            }
        }

        const assignmentById = new Map(assignments.map((assignment) => [toId(assignment._id), assignment]));
        const questionById = new Map();
        for (const assignment of assignments) {
            const questions = Array.isArray(assignment.metadata?.googleForm?.questions)
                ? assignment.metadata.googleForm.questions
                : [];
            questions.forEach((question, index) => {
                questionById.set(
                    questionKey(toId(assignment._id), String(question.questionId || '')),
                    { ...question, number: index + 1 }
                );
            });
        }

        const rows = [];
        const sourceDates = new Map();

        for (const submission of submissions) {
            const assignmentId = toId(submission.assignment);
            const assignment = assignmentById.get(assignmentId);
            const flags = flagsByAssignmentId.get(assignmentId);
            if (!assignment || !flags) continue;

            const date = submission.submittedAt ? new Date(submission.submittedAt) : null;
            if (!date || Number.isNaN(date.getTime())) continue;

            const answers = Array.isArray(submission.answers) ? submission.answers : [];
            const byStandard = new Map();

            for (const answer of answers) {
                const questionId = String(answer?.questionId || '');
                const standardId = standardByQuestion.get(questionKey(assignmentId, questionId));
                if (!standardId) continue;

                const question = questionById.get(questionKey(assignmentId, questionId));
                const points = toNumber(question?.points);
                if (points === null || points <= 0) continue;

                let earned;
                let isCorrect;
                if (question?.type === 'short_answer') {
                    const approvedScore = approvedScores.get(
                        `${assignmentId}:${toId(submission.student)}:${questionId}`
                    );
                    if (approvedScore === undefined) continue;
                    earned = Math.min(approvedScore, points);
                    isCorrect = approvedScore >= points;
                } else {
                    const storedScore = toNumber(answer?.score);
                    if (storedScore !== null) earned = storedScore;
                    else if (answer?.correct === true) earned = points;
                    else if (answer?.correct === false) earned = 0;
                    else continue;
                    isCorrect = answer?.correct === true || answer?.correct === false
                        ? answer.correct
                        : earned >= points;
                }

                if (!byStandard.has(standardId)) {
                    byStandard.set(standardId, { earned: 0, possible: 0, questions: [] });
                }
                const bucket = byStandard.get(standardId);
                bucket.earned += earned;
                bucket.possible += points;
                bucket.questions.push({
                    questionKey: questionId,
                    isCorrect,
                    chosenOption: answerText(answer),
                    correctAnswer: correctAnswerText(question),
                    questionText: String(question?.title || ''),
                    questionType: String(question?.type || ''),
                    questionNumber: question?.number || null,
                    options: questionOptions(question),
                    earned,
                    possible: points
                });
            }

            for (const [standardId, bucket] of byStandard.entries()) {
                const percent = computePercent(bucket.earned, bucket.possible);
                if (percent === null) continue;

                rows.push(createEvidenceRow({
                    studentId: toId(submission.student),
                    standardId,
                    sourceType: 'google_form',
                    sourceId: assignmentId,
                    sourceTitle: String(assignment.title || ''),
                    date,
                    earned: bucket.earned,
                    possible: bucket.possible,
                    percent,
                    scale4: null,
                    precision: 'question',
                    purpose: flags.purpose,
                    teachingOnly: flags.teachingOnly,
                    scoredPoints: Math.max(1, bucket.questions.length),
                    questions: bucket.questions
                }));

                const previous = sourceDates.get(assignmentId);
                if (!previous || date > previous) sourceDates.set(assignmentId, date);
            }
        }

        const sources = [...sourceDates.entries()].map(([assignmentId, date]) => ({
            sourceType: 'google_form',
            sourceId: assignmentId,
            title: String(assignmentById.get(assignmentId)?.title || ''),
            workType: gradeTypeCategoryFromAssignmentKey(assignmentById.get(assignmentId)?.assignmentTypeKey).category || '',
            date
        }));

        return { rows, sources };
    };

    return { collect };
};

export const googleFormEvidenceSource = createGoogleFormEvidenceSource();

export default googleFormEvidenceSource;
