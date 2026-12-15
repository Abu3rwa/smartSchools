import { createEvidenceRow } from './evidenceRow.js';
import { deriveAssessmentKind, ASSESSMENT_KIND } from '../../../utils/assessmentKind.js';
import StandardAssignment from '../../../models/StandardAssignment.js';
import StandardsGradebookEntry from '../../../models/StandardsGradebookEntry.js';
import PracticeAttempt from '../../../models/PracticeAttempt.js';
import Standard from '../../../models/Standard.js';

const EVIDENCE_STATUSES = ['submitted', 'released'];

const toId = (value) => (value ? String(value) : '');
const toNumber = (value) => {
    if (value === null || value === undefined || value === '') return null;
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
};

const text = (value) => String(value || '').trim();

const optionsOf = (options) => (Array.isArray(options) ? options : [])
    .map((option) => ({
        label: text(option?.label),
        text: text(option?.text)
    }))
    .filter((option) => option.label || option.text);

const blanksOf = (blanks) => (Array.isArray(blanks) ? blanks : [])
    .map((blank) => text(blank?.id))
    .filter(Boolean);

const questionFromAttempt = (attempt) => {
    const override = attempt?.teacherOverride?.isCorrect;
    const isCorrect = override === null || override === undefined
        ? Boolean(attempt.isCorrect)
        : Boolean(override);
    return {
        questionKey: String(attempt.questionText || '').trim(),
        isCorrect,
        chosenOption: attempt?.studentAnswer === null || attempt?.studentAnswer === undefined
            ? null
            : String(attempt.studentAnswer),
        correctAnswer: text(attempt?.correctAnswer),
        questionText: text(attempt.questionText),
        questionType: text(attempt.questionType),
        options: optionsOf(attempt.options),
        blanks: blanksOf(attempt.blanks),
        earned: isCorrect ? 1 : 0,
        possible: 1
    };
};

// The test's score counts every answered attempt in the entry's session (see
// countAssessmentAttempts), including a pool question served twice. The
// answer list reads the same attempts so its count matches the score.
const sessionAttempts = (attempts = [], sessionId) => attempts
    .filter((attempt) => toId(attempt?.session) === sessionId)
    .filter((attempt) => attempt?.status === 'answered')
    .filter((attempt) => String(attempt?.questionText || '').trim())
    .sort((a, b) => new Date(a?.answeredAt || a?.createdAt || 0) - new Date(b?.answeredAt || b?.createdAt || 0))
    .map(questionFromAttempt);

// Entries written before sessions were recorded keep the latest answer per
// question.
const latestAttemptsByQuestion = (attempts = []) => {
    const byQuestion = new Map();
    for (const attempt of attempts) {
        const questionKey = String(attempt?.questionText || '').trim();
        if (!questionKey) continue;
        if (attempt?.isCorrect === null || attempt?.isCorrect === undefined) continue;

        const when = new Date(attempt?.answeredAt || attempt?.createdAt || 0).getTime();
        const existing = byQuestion.get(questionKey);
        if (!existing || when >= existing.when) {
            byQuestion.set(questionKey, { attempt, when });
        }
    }

    return [...byQuestion.values()].map(({ attempt }) => questionFromAttempt(attempt));
};

const questionsForEntry = (entry, attempts) => {
    const sessionId = toId(entry?.session);
    return sessionId ? sessionAttempts(attempts, sessionId) : latestAttemptsByQuestion(attempts);
};

export const createStandardsTestEvidenceSource = ({
    models = { StandardAssignment, StandardsGradebookEntry, PracticeAttempt, Standard },
    deriveKind = deriveAssessmentKind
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

        const assignments = await models.StandardAssignment.find({
            school: schoolId,
            class: classId,
            subject: subjectId,
            academicYear,
            standard: { $in: [...standardIdSet] }
        })
            .select('_id standard title assignedDate createdAt practiceConfig generalTest')
            .lean();

        if (assignments.length === 0) return { rows: [], sources: [] };

        const standardDocs = await models.Standard.find({ _id: { $in: [...standardIdSet] }, school: schoolId })
            .select('_id category')
            .lean();
        const standardById = new Map(standardDocs.map((doc) => [toId(doc._id), doc]));

        const tests = assignments
            .filter((assignment) => deriveKind(assignment, standardById.get(toId(assignment.standard)))
                === ASSESSMENT_KIND.STANDARDS_TEST)
            .filter((assignment) => standardIdSet.has(toId(assignment.standard)));

        if (tests.length === 0) return { rows: [], sources: [] };

        const assignmentById = new Map(tests.map((assignment) => [toId(assignment._id), assignment]));
        const assignmentIds = [...assignmentById.keys()];

        const [entries, attempts] = await Promise.all([
            models.StandardsGradebookEntry.find({
                school: schoolId,
                assignment: { $in: assignmentIds },
                status: { $in: EVIDENCE_STATUSES }
            })
                .select('assignment student standard session status percentage score maxScore effectiveScore submittedAt releasedAt updatedAt createdAt')
                .lean(),
            models.PracticeAttempt.find({
                school: schoolId,
                assignment: { $in: assignmentIds },
                student: { $in: [...studentIdSet] }
            })
                .select('assignment student standard session status questionText questionType options blanks studentAnswer correctAnswer isCorrect teacherOverride answeredAt createdAt')
                .lean()
        ]);

        const attemptsByStudentAssignment = new Map();
        for (const attempt of attempts) {
            if (!studentIdSet.has(toId(attempt.student))) continue;
            if (!assignmentById.has(toId(attempt.assignment))) continue;
            const key = `${toId(attempt.student)}:${toId(attempt.assignment)}`;
            if (!attemptsByStudentAssignment.has(key)) attemptsByStudentAssignment.set(key, []);
            attemptsByStudentAssignment.get(key).push(attempt);
        }

        const rows = [];
        const usedAssignments = new Map();

        for (const entry of entries) {
            const assignment = assignmentById.get(toId(entry.assignment));
            if (!assignment) continue;
            if (!studentIdSet.has(toId(entry.student))) continue;
            if (!standardIdSet.has(toId(entry.standard))) continue;

            const date = entry.submittedAt || entry.releasedAt || entry.updatedAt || entry.createdAt;
            const percent = toNumber(entry.percentage);
            if (percent === null && toNumber(entry.maxScore) === null) continue;

            const questions = questionsForEntry(
                entry,
                attemptsByStudentAssignment.get(`${toId(entry.student)}:${toId(entry.assignment)}`) || []
            );

            rows.push(createEvidenceRow({
                studentId: toId(entry.student),
                standardId: toId(entry.standard),
                sourceType: 'standards_test',
                sourceId: toId(assignment._id),
                sourceTitle: String(assignment.title || ''),
                date: date || new Date(),
                earned: entry.score,
                possible: entry.maxScore,
                percent: percent ?? undefined,
                scale4: entry.effectiveScore,
                precision: 'question',
                scoredPoints: questions.length || 1,
                questions
            }));

            usedAssignments.set(toId(assignment._id), assignment);
        }

        const sources = [...usedAssignments.values()].map((assignment) => ({
            sourceType: 'standards_test',
            sourceId: toId(assignment._id),
            title: String(assignment.title || ''),
            date: assignment.assignedDate || assignment.createdAt || null
        }));

        return { rows, sources };
    };

    return { collect };
};

export const standardsTestEvidenceSource = createStandardsTestEvidenceSource();

export default standardsTestEvidenceSource;
