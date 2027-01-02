import ReadingAssignment from '../../../models/ReadingAssignment.js';
import ReadingCompletion from '../../../models/ReadingCompletion.js';
import SimplifiedText from '../../../models/SimplifiedText.js';
import Standard from '../../../models/Standard.js';
import { checkQuestionsOf, readingResults } from '../../readingResults.js';
import { normalizeStandardCode } from '../csvImport/curriculumCsvStandardMatcher.js';
import { createEvidenceRow } from './evidenceRow.js';
import { readingLessonsEnabled } from './evidenceSettings.js';

const SOURCE_TYPE = 'reading_lesson';

const EMPTY = { rows: [], sources: [] };

const toId = (value) => (value ? String(value) : '');

const text = (value) => String(value ?? '').trim();

// The choice on the assignment decides what its answers count for. An
// assignment saved before the choice existed is teaching status only.
const flagsFor = (evidenceUse) => (evidenceUse === 'reported_level'
    ? { purpose: 'summative', teachingOnly: false, category: 'quiz' }
    : { purpose: 'formative', teachingOnly: true, category: 'classwork' });

// Where each question stands among all of the reading's questions, 1, 2, 3...
const questionNumbers = (reading) => new Map(
    [...(reading.comprehensionQuestions || []), ...(reading.criticalThinkingQuestions || [])]
        .sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0))
        .map((question, index) => [toId(question._id), index + 1])
);

const optionsOf = (question) => (question.options || []).map((option, index) => ({
    label: question.type === 'true_false' ? text(option) : String.fromCharCode(65 + index),
    text: text(option)
}));

const describeQuestion = ({ question, isCorrect, answer, number }) => ({
    questionKey: toId(question._id),
    isCorrect,
    questionText: text(question.question),
    questionType: question.type || 'multiple_choice',
    questionNumber: number,
    options: optionsOf(question),
    chosenOption: text(question.options?.[Number(answer)]) || null,
    correctAnswer: text(question.options?.[question.correctIndex]),
    earned: isCorrect ? 1 : 0,
    possible: 1
});

/**
 * Reading lesson evidence. A reading belongs to the school library, so its
 * questions carry a standard code, which is matched here to the unit's own
 * standards. Only multiple choice and true/false answers are marked, so a
 * tagged short answer is never evidence. A removed assignment keeps the work
 * students handed in, so it still counts.
 */
export const createReadingLessonEvidenceSource = ({
    models = { ReadingAssignment, ReadingCompletion, SimplifiedText, Standard }
} = {}) => {
    const collect = async ({
        schoolId,
        academicYear,
        standardIds = [],
        studentIds = [],
        evidence = null
    }) => {
        if (!readingLessonsEnabled(evidence)) return EMPTY;

        const standards = [...new Set(standardIds.map(toId).filter(Boolean))];
        const students = [...new Set(studentIds.map(toId).filter(Boolean))];
        if (standards.length === 0 || students.length === 0) return EMPTY;

        const [unitStandards, assignments] = await Promise.all([
            models.Standard.find({ _id: { $in: standards }, school: schoolId }).select('_id code').lean(),
            models.ReadingAssignment.find({ school: schoolId, academicYear, students: { $in: students } })
                .select('_id text evidenceUse')
                .lean()
        ]);
        const standardByCode = new Map(unitStandards
            .map((standard) => [normalizeStandardCode(standard.code), toId(standard._id)])
            .filter(([code]) => code));
        if (standardByCode.size === 0 || assignments.length === 0) return EMPTY;

        const readings = await models.SimplifiedText.find({
            school: schoolId,
            _id: { $in: [...new Set(assignments.map((assignment) => toId(assignment.text)))] },
            'comprehensionQuestions.standardCode': { $in: [...standardByCode.keys()] }
        })
            .select('title comprehensionQuestions criticalThinkingQuestions._id criticalThinkingQuestions.order')
            .lean();
        const readingById = new Map(readings.map((reading) => [toId(reading._id), {
            title: reading.title,
            check: checkQuestionsOf(reading.comprehensionQuestions),
            numbers: questionNumbers(reading)
        }]));
        const assignmentById = new Map(assignments
            .filter((assignment) => readingById.has(toId(assignment.text)))
            .map((assignment) => [toId(assignment._id), assignment]));
        if (assignmentById.size === 0) return EMPTY;

        const completions = await models.ReadingCompletion.find({
            school: schoolId,
            student: { $in: students },
            assignment: { $in: [...assignmentById.keys()] }
        })
            .select('student assignment responses completedAt correctCount totalCount')
            .lean();

        const rows = [];
        const sources = [];
        for (const completion of completions) {
            const assignmentId = toId(completion.assignment);
            const assignment = assignmentById.get(assignmentId);
            const reading = readingById.get(toId(assignment?.text));
            if (!reading) continue;
            const { questionResults } = readingResults(reading.check, completion);
            // The questions changed after this was handed in, so the answers no longer fit them.
            if (!questionResults) continue;

            const correctById = new Map(questionResults.map(({ questionId, isCorrect }) => [questionId, isCorrect]));
            const answerById = new Map(completion.responses.map(({ questionId, answer }) => [toId(questionId), answer]));
            const questionsByStandard = new Map();
            for (const question of reading.check) {
                const standardId = standardByCode.get(normalizeStandardCode(question.standardCode));
                const questionId = toId(question._id);
                if (!standardId || !correctById.has(questionId)) continue;
                if (!questionsByStandard.has(standardId)) questionsByStandard.set(standardId, []);
                questionsByStandard.get(standardId).push(describeQuestion({
                    question,
                    isCorrect: correctById.get(questionId),
                    answer: answerById.get(questionId),
                    number: reading.numbers.get(questionId)
                }));
            }
            if (questionsByStandard.size === 0) continue;

            const flags = flagsFor(assignment.evidenceUse);
            for (const [standardId, questions] of questionsByStandard) {
                rows.push(createEvidenceRow({
                    studentId: toId(completion.student),
                    standardId,
                    sourceType: SOURCE_TYPE,
                    sourceId: assignmentId,
                    sourceTitle: reading.title,
                    date: completion.completedAt,
                    precision: 'question',
                    earned: questions.filter((question) => question.isCorrect).length,
                    possible: questions.length,
                    scoredPoints: questions.length,
                    questions,
                    ...flags
                }));
            }
            sources.push({
                sourceType: SOURCE_TYPE,
                sourceId: assignmentId,
                title: reading.title,
                date: completion.completedAt,
                workType: flags.category
            });
        }

        // Students hand in one reading on different days, maybe in different
        // semesters. One entry per hand-in, newest first, lets the collector
        // keep the newest one inside the period it shows.
        sources.sort((a, b) => new Date(b.date) - new Date(a.date));
        return { rows, sources };
    };

    return { collect };
};

export const readingLessonEvidenceSource = createReadingLessonEvidenceSource();

export default readingLessonEvidenceSource;
