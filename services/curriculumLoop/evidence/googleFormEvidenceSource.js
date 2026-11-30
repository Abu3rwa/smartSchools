import { computePercent, createEvidenceRow } from './evidenceRow.js';
import Assignment from '../../../models/Assignment.js';
import GoogleFormSubmission from '../../../models/GoogleFormSubmission.js';
import GoogleFormQuestionStandard from '../../../models/GoogleFormQuestionStandard.js';

const toId = (value) => (value ? String(value) : '');
const toNumber = (value) => {
    if (value === null || value === undefined || value === '') return null;
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
};

const questionKey = (assignmentId, questionId) => `${assignmentId}:${questionId}`;

const answerText = (answer) => {
    const values = Array.isArray(answer?.values) ? answer.values : [];
    const text = values.map((value) => String(value ?? '').trim()).filter(Boolean).join(' | ');
    return text ? text.slice(0, 200) : null;
};

/**
 * Google Forms evidence: a quiz form's per-answer grades (Google's
 * `answers[].grade`) are summed per tagged standard. Only graded, tagged
 * questions with real points count; an ungraded question never becomes a
 * zero, and an untagged question is ignored.
 */
export const createGoogleFormEvidenceSource = ({
    models = { Assignment, GoogleFormSubmission, GoogleFormQuestionStandard }
} = {}) => {
    const collect = async ({
        schoolId,
        classId,
        subjectId,
        academicYear,
        standardIds = [],
        studentIds = []
    }) => {
        const standardIdSet = new Set(standardIds.map(toId).filter(Boolean));
        const studentIdSet = new Set(studentIds.map(toId).filter(Boolean));
        if (standardIdSet.size === 0 || studentIdSet.size === 0) {
            return { rows: [], sources: [] };
        }

        const assignments = await models.Assignment.find({
            school: schoolId,
            class: classId,
            subject: subjectId,
            academicYear,
            assignmentTypeKey: 'google_form',
            status: { $ne: 'draft' }
        })
            .select('_id title assignedDate dueDate metadata.googleForm.questions')
            .lean();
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

        const submissions = await models.GoogleFormSubmission.find({
            school: schoolId,
            assignment: { $in: assignmentIds },
            student: { $in: [...studentIdSet] }
        })
            .select('assignment student submittedAt answers')
            .lean();
        if (submissions.length === 0) return { rows: [], sources: [] };

        const assignmentById = new Map(assignments.map((assignment) => [toId(assignment._id), assignment]));
        const questionById = new Map();
        for (const assignment of assignments) {
            const questions = Array.isArray(assignment.metadata?.googleForm?.questions)
                ? assignment.metadata.googleForm.questions
                : [];
            for (const question of questions) {
                questionById.set(
                    questionKey(toId(assignment._id), String(question.questionId || '')),
                    question
                );
            }
        }

        const rows = [];
        const sourceDates = new Map();

        for (const submission of submissions) {
            const assignmentId = toId(submission.assignment);
            const assignment = assignmentById.get(assignmentId);
            if (!assignment) continue;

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
                const score = toNumber(answer?.score);
                // Ungraded submissions and questions without points are not
                // evidence: neither may silently read as a zero.
                if (score === null || points === null || points <= 0) continue;

                if (!byStandard.has(standardId)) {
                    byStandard.set(standardId, { earned: 0, possible: 0, questions: [] });
                }
                const bucket = byStandard.get(standardId);
                bucket.earned += score;
                bucket.possible += points;
                bucket.questions.push({
                    questionKey: questionId,
                    isCorrect: answer?.correct === true || answer?.correct === false
                        ? answer.correct
                        : score >= points,
                    chosenOption: answerText(answer)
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
            date
        }));

        return { rows, sources };
    };

    return { collect };
};

export const googleFormEvidenceSource = createGoogleFormEvidenceSource();

export default googleFormEvidenceSource;
