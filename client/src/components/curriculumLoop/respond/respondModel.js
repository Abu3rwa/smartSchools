import {
    buildObjectivePayload,
    createObjectiveFields,
    getObjectiveDraftErrorKey
} from '../../../utils/questionPoolDefinitions.js';
import {
    MAX_IMPORT_FILE_BYTES,
    buildAiPrompt,
    parseQuestionImport
} from '../../../utils/questionImportCsv.js';

// The rules behind the Give practice window: what is ticked, which questions go
// where, and what may be sent. Question formats stay with the assign page's own
// helpers, so both places accept exactly the same questions.

export const MAX_QUESTIONS = 20;
export const NEW_QUESTION_TYPES = ['multiple_choice', 'true_false', 'short_answer'];
export const LANGUAGE_NAMES = { en: 'English', ar: 'Arabic' };

const DUE_IN_DAYS = 7;
const MIN_CHOICES = 2;
const MAX_CHOICES = 4;
const CHOICE_LABELS = ['A', 'B', 'C', 'D'];
const ANSWER_SEPARATOR = '~';
const ARABIC_SUBJECT = /arabic|islam|quran|عرب|إسلام|اسلام|قرآن/i;

const clean = (value) => String(value ?? '').trim();

export const createKey = () => (
    globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`
);

/** The same weekday next week, as the date input wants it. */
export const defaultDueDate = (today = new Date()) => {
    const due = new Date(today.getFullYear(), today.getMonth(), today.getDate() + DUE_IN_DAYS);
    const pad = (number) => String(number).padStart(2, '0');
    return `${due.getFullYear()}-${pad(due.getMonth() + 1)}-${pad(due.getDate())}`;
};

export const defaultLanguage = (subject) => (ARABIC_SUBJECT.test(clean(subject)) ? 'ar' : 'en');

/** Questions on screen carry where they came from; the question itself stays untouched. */
export const toEntries = (questions, source) => (questions || []).map(({ reason = null, ...question }) => ({
    key: createKey(),
    source,
    reason,
    question
}));

export const toQuestions = (entries) => entries.map((entry) => entry.question);

/** Questions these students already met in SkillPath, by their words. */
export const seenTexts = (texts) => new Set((texts || []).map((text) => clean(text).toLowerCase()));
const isSeen = (entry, seen) => seen.has(clean(entry.question.questionText).toLowerCase());

/**
 * A quick check only shows new questions, so anything met in SkillPath can be
 * practised again but never lands in the check.
 */
export const splitReady = ({ questions, practiceTarget, checkTarget, seen = new Set(), checkOnly = false }) => {
    const entries = toEntries(questions, 'ready');
    const usable = checkOnly ? entries.filter((entry) => !isSeen(entry, seen)) : entries;
    return {
        practice: usable.slice(0, practiceTarget),
        check: usable.slice(practiceTarget).filter((entry) => !isSeen(entry, seen)).slice(0, checkTarget)
    };
};

/**
 * New questions fill the practice first and then the quick check, so one prompt
 * can supply both. Anything left over is extra practice.
 */
export const shareOut = ({ added, practice, check, practiceTarget, checkTarget }) => {
    const forPractice = Math.max(0, practiceTarget - practice.length);
    const forCheck = Math.max(0, checkTarget - check.length);
    const [first, middle, rest] = [
        added.slice(0, forPractice),
        added.slice(forPractice, forPractice + forCheck),
        added.slice(forPractice + forCheck)
    ];
    return { practice: [...practice, ...first, ...rest], check: [...check, ...middle] };
};

export const missingCount = ({ practice, check, practiceTarget, checkTarget }) => (
    Math.max(0, practiceTarget - practice.length) + Math.max(0, checkTarget - check.length)
);

/* ---------- writing and editing one question ---------- */

export const createDraft = (questionType, questionText = '') => ({
    questionType,
    questionText,
    options: questionType === 'multiple_choice' ? CHOICE_LABELS.map((label) => ({ label, text: '' })) : [],
    correctAnswer: '',
    answersText: '',
    ...createObjectiveFields({})
});

export const draftFromQuestion = (question) => ({
    ...createDraft(question.questionType, question.questionText),
    options: (question.options || []).map((option) => ({ ...option })),
    correctAnswer: clean(question.correctAnswer),
    answersText: (question.acceptableAnswers?.length ? question.acceptableAnswers : [question.correctAnswer])
        .map(clean).filter(Boolean).join(` ${ANSWER_SEPARATOR} `),
    ...createObjectiveFields(question)
});

export const canAddChoice = (draft) => draft.options.length < MAX_CHOICES;
export const canRemoveChoice = (draft) => draft.options.length > MIN_CHOICES;

export const addChoice = (draft) => ({
    ...draft,
    options: [...draft.options, { label: CHOICE_LABELS[draft.options.length], text: '' }]
});

/** Choices keep their letters in order; the right answer stays with its text. */
export const removeChoice = (draft, index) => {
    const rightIndex = draft.options.findIndex((option) => option.label === draft.correctAnswer);
    const options = draft.options
        .filter((_, position) => position !== index)
        .map((option, position) => ({ ...option, label: CHOICE_LABELS[position] }));
    let correctAnswer = '';
    if (rightIndex >= 0 && rightIndex !== index) {
        correctAnswer = CHOICE_LABELS[rightIndex > index ? rightIndex - 1 : rightIndex];
    }
    return { ...draft, options, correctAnswer };
};

const answersOf = (draft) => draft.answersText.split(ANSWER_SEPARATOR).map(clean).filter(Boolean);

/** What still has to be fixed, as a text key; empty when the question can be used. */
export const draftProblem = (draft) => {
    if (!clean(draft.questionText)) return 'textMissing';
    if (draft.questionType === 'multiple_choice') {
        const texts = draft.options.map((option) => clean(option.text));
        if (texts.some((text) => !text)) return 'choiceEmpty';
        if (new Set(texts.map((text) => text.toLowerCase())).size < texts.length) return 'choicesSame';
        return draft.options.some((option) => option.label === draft.correctAnswer) ? '' : 'rightMissing';
    }
    if (draft.questionType === 'true_false') return draft.correctAnswer ? '' : 'trueFalseMissing';
    if (draft.questionType === 'short_answer') return answersOf(draft).length > 0 ? '' : 'answerMissing';
    return getObjectiveDraftErrorKey(draft.questionType, draft, draft.questionText);
};

/** Keeps everything the form does not show, such as a reading text or an explanation. */
export const questionFromDraft = (draft, original = {}) => {
    const base = { ...original, questionType: draft.questionType, questionText: clean(draft.questionText) };
    if (draft.questionType === 'multiple_choice') {
        return {
            ...base,
            options: draft.options.map((option) => ({ ...option, text: clean(option.text) })),
            correctAnswer: draft.correctAnswer
        };
    }
    if (draft.questionType === 'true_false') return { ...base, correctAnswer: draft.correctAnswer };
    if (draft.questionType === 'short_answer') {
        const answers = answersOf(draft);
        return {
            ...base,
            correctAnswer: answers[0],
            acceptableAnswers: answers,
            ...(original.gradingMode === 'rubric' ? { modelAnswer: answers[0] } : { gradingMode: 'normalized_match' })
        };
    }
    // The authored columns of an imported row are replaced by the edited rows.
    const {
        matching_pairs: _pairs, ordering_items: _items, blank_answers: _blanks, numeric_rule: _rule,
        correctAnswer: _answer, ...kept
    } = base;
    return { ...kept, ...buildObjectivePayload(draft.questionType, draft) };
};

/** The answer as the teacher reads it: marked choices, or a short list. */
export const answerView = (question) => {
    if (question.questionType === 'true_false') {
        return {
            choices: ['True', 'False'].map((value) => ({ text: value, isWord: true, right: question.correctAnswer === value })),
            answers: []
        };
    }
    if (question.options?.length > 0) {
        const right = clean(question.correctAnswer).split('|').map(clean);
        return {
            choices: question.options.map((option) => ({ text: option.text, right: right.includes(option.label) })),
            answers: []
        };
    }
    const fields = createObjectiveFields(question);
    const or = (text) => text.split(ANSWER_SEPARATOR).join(' / ');
    const byType = {
        matching: () => fields.matchingPairs.map((pair) => `${pair.left} = ${pair.right}`),
        ordering: () => fields.orderingItems.map((item, index) => `${index + 1}. ${item.text}`),
        fill_in_blank: () => fields.blanks.map((blank) => or(blank.acceptsText)),
        numeric_response: () => {
            const rule = fields.numericRule;
            const value = rule.mode === 'range' ? `${rule.min} – ${rule.max}` : rule.value;
            return [`${value} ${rule.unit || ''}`.trim()];
        }
    };
    const answers = byType[question.questionType]?.()
        || (question.acceptableAnswers?.length ? question.acceptableAnswers : [question.correctAnswer]);
    return { choices: [], answers: answers.map(clean).filter(Boolean) };
};

/* ---------- bringing questions from another AI tool ---------- */

const FENCED = /```[a-z]*[ \t]*\r?\n([\s\S]*?)```/i;

/** Reads a pasted answer. AI tools often wrap it in a code block with a sentence around it. */
export const readQuestions = (rawText) => {
    const text = clean(rawText);
    const fenced = text.match(FENCED);
    const { rows, fatal } = parseQuestionImport(fenced ? fenced[1].trim() : text.replace(/^```[a-z]*\s*/i, ''));
    if (fatal) return { fatal, ready: [], problems: [] };
    return {
        fatal: '',
        ready: rows.filter((row) => row.errors.length === 0),
        problems: rows.filter((row) => row.errors.length > 0)
    };
};

export const isFileTooLarge = (file) => file.size > MAX_IMPORT_FILE_BYTES;

const mistakeLines = ({ question, correctAnswer, choices, typedWrong }) => [
    `Question: ${question}`,
    ...(correctAnswer ? [`Right answer: ${correctAnswer}`] : []),
    ...choices.map((choice) => `Wrong answer chosen by ${choice.count}: ${choice.text}`),
    ...(typedWrong > 0 ? [`Wrong typed answers: ${typedWrong}`] : [])
].join('\n');

/** The assign page's CSV prompt, with these students' mistakes added. Never a name. */
export const buildMistakePrompt = ({ context, count, language }) => {
    const { subject, grade, standard, studentLines, mistakes } = context;
    return [
        buildAiPrompt({ subject, grade, standardName: standard.name, count, languageName: LANGUAGE_NAMES[language] }),
        `Students (labels only, no names):\n${studentLines.join('\n')}`,
        mistakes.length > 0
            ? `What they got wrong (use this only to understand their mistakes):\n${mistakes.map(mistakeLines).join('\n\n')}`
            : 'Only total marks are known, so cover the usual mistakes on this skill.',
        'Write new questions that fix these mistakes. Do not copy or reword a question above.'
    ].join('\n\n');
};

/* ---------- students and sending ---------- */

/**
 * Everyone who needs help is ticked, except those who still have this practice
 * to do. `tickAll` is for a window about one student, who was already chosen.
 */
export const toStudentChoices = ({ students, preview, tickAll = false }) => {
    const known = new Map(preview.students.map((student) => [student.id, student]));
    return students.filter((student) => known.has(student.id)).map((student) => {
        const { hasAccount, openPracticeSince, quizLimitReached = false } = known.get(student.id);
        return { ...student, hasAccount, openPracticeSince, quizLimitReached, ticked: tickAll || !openPracticeSince };
    });
};

/** The report quiz: a student at the school's limit cannot get one, and one who just had help is ticked. */
export const toQuizChoices = ({ students, preview }) => toStudentChoices({ students, preview, tickAll: true })
    .filter((student) => !student.quizLimitReached)
    .map((student) => ({ ...student, openPracticeSince: null, ticked: students.find(({ id }) => id === student.id).ticked !== false }));

const ALOUD_COUNT = 4;
const EASY_TO_ASK = ['short_answer', 'true_false', 'multiple_choice'];

/**
 * Questions to ask aloud. The report quiz keeps the first new ones for itself, so
 * it is ready after Got it. Questions met in SkillPath cannot be in the quiz, so
 * they are asked first, then short ones without a reading text.
 */
export const pickAloud = ({ questions, quizCount, seen = new Set() }) => {
    const entries = toEntries(questions, 'ready');
    const forQuiz = new Set(entries.filter((entry) => !isSeen(entry, seen)).slice(0, quizCount));
    const rank = (entry) => (isSeen(entry, seen) ? 0 : 10) + (entry.question.passageText ? 5 : 0)
        + (EASY_TO_ASK.includes(entry.question.questionType) ? 0 : 1);
    return entries.filter((entry) => !forQuiz.has(entry)).sort((a, b) => rank(a) - rank(b)).slice(0, ALOUD_COUNT);
};

export const decisionFor = ({ suggested, studentCount }) => {
    if (studentCount === 1) return 'individual';
    return ['individual', 'small_group', 'whole_class'].includes(suggested) ? suggested : 'small_group';
};

const textKey = (entry) => clean(entry.question.questionText).toLowerCase().replace(/\s+/g, ' ');

/** The quick check proves nothing when it asks what the practice already asked. */
const hasRepeats = (practice, check) => {
    const practised = new Set(practice.map(textKey));
    return check.some((entry) => practised.has(textKey(entry)));
};

/** Why Send is not possible yet, as a text key; empty when everything is ready. */
export const sendProblem = ({ tickedCount, practice, check, wantsCheck, blocked, checkBlocked, seen = new Set(), checkOnly = false }) => {
    if (tickedCount === 0) return 'chooseStudent';
    if (blocked) return blocked;
    if (wantsCheck && checkBlocked) return checkBlocked;
    if (practice.length === 0) return 'addQuestions';
    if (wantsCheck && check.length === 0) return 'addCheckQuestions';
    if (wantsCheck && hasRepeats(practice, check)) return 'repeated';
    if ((checkOnly ? practice : wantsCheck ? check : []).some((entry) => isSeen(entry, seen))) return 'seenInSkillpath';
    if (practice.length > MAX_QUESTIONS || (wantsCheck && check.length > MAX_QUESTIONS)) return 'tooMany';
    return '';
};

/** A ready question written out as a worked example: the question, its choices, the answer and why. */
export const exampleText = (question, t) => {
    if (!question) return '';
    const answer = (question.options || []).find((option) => option.label === question.correctAnswer)?.text || question.correctAnswer;
    return [
        question.instruction,
        question.questionText,
        ...(question.options || []).map((option) => `${option.label}. ${option.text}`),
        t('teaching.answerLine', { answer }),
        question.explanation
    ].filter(Boolean).join('\n');
};

/** The line above Send, so nobody has to scroll up to check the choices. */
export const optionsSummary = ({ options, usesCheck, locale, t }) => [
    t(`options.${options.sessionType}`),
    options.dueDate
        ? t('summary.due', {
            date: new Date(`${options.dueDate}T00:00:00`).toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short' })
        })
        : t('summary.noDue'),
    t(usesCheck ? 'summary.checkOn' : 'summary.checkOff')
].join(' · ');

const KNOWN_ERRORS = [
    'RESPOND_IN_PROGRESS',
    'REASSESSMENT_CAP_REACHED',
    'RESPOND_INVALID_QUESTION',
    'RESPOND_WEAK_QUESTION',
    'RESPOND_REPEATED_QUESTION',
    'RESPOND_SEEN_IN_SKILLPATH',
    'RESPOND_LIVE_QUESTION',
    'RESPOND_TEACHING_SHOWS_CODE',
    'RETEACH_CYCLE_UNKNOWN_STUDENT',
    'RETEACH_CYCLE_CLOSED',
    'RESPOND_ALREADY_DONE',
    'RESPOND_QUIZ_OPEN',
    'REASSESSMENT_CORRECTIVE_REQUIRED'
];

export const sendErrorKey = (error) => {
    const code = error?.response?.data?.code;
    return KNOWN_ERRORS.includes(code) ? code : 'other';
};
