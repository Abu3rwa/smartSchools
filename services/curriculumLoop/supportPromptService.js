/**
 * Copy AI prompt (D3). Builds one ready-to-paste prompt from data the teacher
 * can already see on the Academic Excellence screen, for use in an outside AI
 * tool. It carries no student name, email or id — students appear only as
 * S1…Sn refs, reshuffled on every call — and a chosen answer is forwarded only
 * when it matches an authored option; typed answers are counted, never quoted.
 *
 * Questions count as evidence only once pasted back and imported through the
 * existing question CSV parser; the prompt itself writes nothing.
 */

import { PRIVACY_RULES, CONTENT_RULES } from '../aiPromptSafety.js';
import { assertCondition } from '../curriculum/curriculumErrors.js';
import { assertClassSubjectStaffAccess } from './unitLookup.js';
import { authoredChoice, normalizeAuthoredOptions } from './authoredWording.js';
import ReteachCycle from '../../models/ReteachCycle.js';
import Standard from '../../models/Standard.js';
import Class from '../../models/Class.js';
import Subject from '../../models/Subject.js';
import Student from '../../models/Student.js';
import PracticeAttempt from '../../models/PracticeAttempt.js';

const toId = (value) => (value ? String(value) : '');
const toText = (value) => String(value ?? '').trim();

// Mirrors client questionImportCsv.js CSV_HEADERS; a test pins the two together.
export const SUPPORT_PROMPT_CSV_HEADERS = [
    'question_type',
    'question_text',
    'option_a',
    'option_b',
    'option_c',
    'option_d',
    'option_e',
    'option_f',
    'correct_answer',
    'explanation',
    'difficulty',
    'matching_pairs',
    'ordering_items',
    'blank_answers',
    'numeric_rule',
    'passage_id',
    'passage_title',
    'passage_text'
];

export const SUPPORT_PROMPT_KINDS = ['questions', 'lesson', 'task'];
export const SUPPORT_PROMPT_MAX_QUESTIONS = 8;

const fisherYates = (list) => {
    const copy = [...list];
    for (let index = copy.length - 1; index > 0; index -= 1) {
        const swap = Math.floor(Math.random() * (index + 1));
        [copy[index], copy[swap]] = [copy[swap], copy[index]];
    }
    return copy;
};

/**
 * Shuffles the students and hands out S1…Sn refs, so the same group yields a
 * different mapping on every copy. Returns [{ ref, studentId }] plus a lookup
 * from studentId to ref for building the evidence lines.
 */
export const assignStudentRefs = (studentIds = [], shuffle = fisherYates) => {
    const clean = (Array.isArray(studentIds) ? studentIds : []).map(toId).filter(Boolean);
    const ordered = shuffle(clean);
    const refs = ordered.map((studentId, index) => ({ ref: `S${index + 1}`, studentId }));
    const refByStudent = new Map(refs.map((entry) => [entry.studentId, entry.ref]));
    return { refs, refByStudent };
};

/**
 * Aggregates the target students' attempts into per-question stats, mapping
 * every wrong answer to the S-refs that chose it. Authored wording only; other
 * wrong answers are counted, never quoted.
 */
export const aggregateMissedQuestions = (attempts = [], refByStudent = new Map()) => {
    const byQuestion = new Map();

    for (const attempt of Array.isArray(attempts) ? attempts : []) {
        const questionText = toText(attempt?.questionText);
        if (!questionText) continue;
        if (attempt?.isCorrect === null || attempt?.isCorrect === undefined) continue;
        const effective = attempt?.teacherOverride?.isCorrect != null
            ? attempt.teacherOverride.isCorrect
            : attempt.isCorrect;

        const ref = refByStudent.get(toId(attempt?.student)) || null;

        if (!byQuestion.has(questionText)) {
            byQuestion.set(questionText, {
                questionText,
                correctAnswer: toText(attempt?.correctAnswer),
                options: normalizeAuthoredOptions(attempt?.options),
                answers: 0,
                incorrect: 0,
                wrongByChoice: new Map(),
                otherWrong: 0
            });
        }
        const entry = byQuestion.get(questionText);
        if (!entry.correctAnswer) entry.correctAnswer = toText(attempt?.correctAnswer);
        if (entry.options.length === 0) entry.options = normalizeAuthoredOptions(attempt?.options);

        entry.answers += 1;
        if (effective) continue;

        entry.incorrect += 1;
        const choice = authoredChoice(entry.options, attempt?.studentAnswer);
        if (choice) {
            if (!entry.wrongByChoice.has(choice)) entry.wrongByChoice.set(choice, new Set());
            if (ref) entry.wrongByChoice.get(choice).add(ref);
        } else {
            entry.otherWrong += 1;
        }
    }

    return [...byQuestion.values()]
        .filter((entry) => entry.incorrect > 0)
        .map((entry) => ({
            questionText: entry.questionText,
            correctAnswer: entry.correctAnswer,
            answers: entry.answers,
            incorrect: entry.incorrect,
            wrongChoices: [...entry.wrongByChoice.entries()]
                .map(([text, refs]) => ({ text, refs: [...refs].sort(), count: refs.size }))
                .sort((a, b) => b.count - a.count || a.text.localeCompare(b.text)),
            otherWrong: entry.otherWrong
        }))
        .sort((a, b) => b.incorrect - a.incorrect || b.answers - a.answers);
};

const formatStudentLine = (entry) => {
    const percent = Number.isFinite(Number(entry.percent)) ? `${Math.round(Number(entry.percent))}%` : 'no score yet';
    return `${entry.ref} — ${entry.status === 'met' ? 'met' : 'not yet'} — latest ${percent}`;
};

const formatQuestionBlock = (entry, index) => {
    const parts = [`Question ${index + 1}: ${entry.questionText}`];
    if (entry.correctAnswer) parts.push(`Correct answer: ${entry.correctAnswer}`);
    parts.push(`Answers: ${entry.answers}; incorrect: ${entry.incorrect}`);
    if (entry.wrongChoices.length) {
        parts.push(`Wrong options chosen: ${entry.wrongChoices
            .map((choice) => `"${choice.text}" (${choice.count}${choice.refs.length ? `; ${choice.refs.join(', ')}` : ''})`)
            .join(', ')}`);
    }
    if (entry.otherWrong) parts.push(`Other incorrect answers (wording withheld): ${entry.otherWrong}`);
    return parts.join('\n');
};

const outputContract = (kind, count, lang) => {
    const arabicLine = lang === 'ar'
        ? 'Write the entire output in Modern Standard Arabic (no dialect, no religious formulas).'
        : 'Write the entire output in English.';
    if (kind === 'lesson') {
        return `${arabicLine}
Return a short reteach lesson as 3 to 6 numbered plain-text steps. No tables and no CSV.`;
    }
    if (kind === 'task') {
        return `${arabicLine}
Return one written task: a short task prompt, three success criteria, and a 0–4 rubric as four bullet levels. No CSV.`;
    }
    return `${arabicLine}
Return ONLY CSV rows with exactly these headers, comma-separated, one row per question:
${SUPPORT_PROMPT_CSV_HEADERS.join(',')}
Produce ${count} questions. Use question_type multiple_choice or true_false and put the correct option letter (A–D) in correct_answer. Do not add any other text.`;
};

export const buildSupportPrompt = ({
    subject = 'General Studies',
    grade = '',
    standard = {},
    kind = 'questions',
    lang = 'en',
    count = 6,
    students = [],
    missedQuestions = []
}) => {
    const code = toText(standard.code);
    const name = toText(standard.name);
    const requestLabel = kind === 'lesson'
        ? 'A short reteach lesson'
        : kind === 'task'
            ? 'A written task'
            : `Practice questions (${count})`;

    const studentLines = students.length
        ? students.map(formatStudentLine).join('\n')
        : 'No students are listed for this cycle.';
    const questionBlocks = missedQuestions.length
        ? missedQuestions.map(formatQuestionBlock).join('\n\n')
        : 'No question-level answers were recorded for these students yet.';

    return `You are an experienced K-12 teacher helping a colleague prepare support for a small group of students on one standard. Use only the information below.

Subject: ${subject}
Grade: ${grade || 'not specified'}
Standard: ${code}${name ? ` — ${name}` : ''}
Requested: ${requestLabel}

STUDENTS (refs only):
${studentLines}

MOST-MISSED QUESTIONS (authored wording only):
${questionBlocks}

OUTPUT:
${outputContract(kind, count, lang)}

${PRIVACY_RULES}

${CONTENT_RULES}`;
};

export const createSupportPromptService = ({
    models = { ReteachCycle, Standard, Class, Subject, Student, PracticeAttempt },
    assertAccess = assertClassSubjectStaffAccess,
    resolveMastery = (studentId, standardId) => PracticeAttempt.calculateMastery(studentId, standardId),
    shuffle = fisherYates
} = {}) => {
    const loadCycle = async ({ req, id }) => {
        const cycle = await models.ReteachCycle.findOne({ _id: id, school: req.schoolId }).lean();
        assertCondition(cycle, 404, 'Reteach cycle not found', { code: 'RETEACH_CYCLE_NOT_FOUND' });
        await assertAccess({ req, classId: toId(cycle.class), subjectId: toId(cycle.subject) });
        return cycle;
    };

    const loadContext = async ({ req, cycle }) => {
        const [standard, classDoc, subject] = await Promise.all([
            models.Standard.findOne({ _id: cycle.standard, school: req.schoolId }).lean(),
            models.Class.findById(cycle.class).select('grade name').lean(),
            models.Subject.findById(cycle.subject).select('name').lean()
        ]);
        assertCondition(standard, 404, 'The standard was not found', { code: 'STANDARD_NOT_FOUND' });
        return { standard, classDoc, subjectName: subject?.name || 'General Studies' };
    };

    const loadStudents = async ({ req, cycle }) => {
        const ids = (Array.isArray(cycle.students) ? cycle.students : []).map(toId).filter(Boolean);
        if (ids.length === 0) return [];
        const students = await models.Student.find({ _id: { $in: ids }, school: req.schoolId })
            .select('firstName lastName')
            .lean();
        const byId = new Map(students.map((student) => [toId(student._id), student]));
        return ids.filter((id) => byId.has(id));
    };

    const getPrompt = async ({ req, id, kind = 'questions', lang = 'en', count = 6 }) => {
        const cycle = await loadCycle({ req, id });
        const context = await loadContext({ req, cycle });
        const studentIds = await loadStudents({ req, cycle });

        const { refs, refByStudent } = assignStudentRefs(studentIds, shuffle);

        const statuses = await Promise.all(refs.map(async (entry) => {
            const mastery = await resolveMastery(entry.studentId, toId(cycle.standard));
            return {
                ref: entry.ref,
                studentId: entry.studentId,
                status: mastery?.isMastered ? 'met' : 'not yet',
                percent: mastery?.percentage
            };
        }));

        const attempts = studentIds.length
            ? await models.PracticeAttempt.find({
                school: req.schoolId,
                student: { $in: studentIds },
                standard: cycle.standard,
                status: { $in: ['answered', 'pending_review'] }
            }).select('student questionText correctAnswer options studentAnswer isCorrect teacherOverride').lean()
            : [];
        const missedQuestions = aggregateMissedQuestions(attempts, refByStudent)
            .slice(0, SUPPORT_PROMPT_MAX_QUESTIONS);

        const safeKind = SUPPORT_PROMPT_KINDS.includes(kind) ? kind : 'questions';
        const safeLang = lang === 'ar' ? 'ar' : 'en';
        const numericCount = Number(count);
        const safeCount = Number.isFinite(numericCount)
            ? Math.min(Math.max(Math.round(numericCount), 1), 20)
            : 6;

        const prompt = buildSupportPrompt({
            subject: context.subjectName,
            grade: context.classDoc?.grade || '',
            standard: context.standard,
            kind: safeKind,
            lang: safeLang,
            count: safeCount,
            students: statuses,
            missedQuestions
        });

        return { prompt, refs };
    };

    return { getPrompt };
};

export const supportPromptService = createSupportPromptService();

export default supportPromptService;
