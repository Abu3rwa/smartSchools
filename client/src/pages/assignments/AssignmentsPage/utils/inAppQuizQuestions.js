import {
    PRACTICE_MAX_OPTIONS,
    PRACTICE_MAX_ORDER_ITEMS,
    PRACTICE_MIN_OPTIONS,
    PRACTICE_MIN_ORDER_ITEMS,
    PRACTICE_PAIR_SEPARATOR,
} from '../../../../constants/practiceQuestionTypes.js';
import {
    createBlankObjectiveFields,
    createObjectiveFields,
    getObjectiveDraftErrorKey,
} from '../../../../utils/questionPoolDefinitions.js';

export const IN_APP_QUIZ_TYPES = [
    'multiple_choice',
    'true_false',
    'short_answer',
    'multiple_select',
    'fill_in_blank',
    'matching',
    'ordering',
    'numeric_response',
];

export const MAX_IN_APP_QUESTIONS = 100;
// A multiple-choice row is served with up to four options; multi-select can carry
// the full practice range. Both share the same positional A..F labels.
const MULTIPLE_CHOICE_MAX_OPTIONS = 4;
export const IN_APP_OPTION_LABELS = ['A', 'B', 'C', 'D', 'E', 'F'];

const MIN_PAIRS = 2;

const text = (value) => String(value ?? '').trim();
// What a teacher is still typing keeps its spaces; the server trims when it saves.
const typed = (value) => String(value ?? '');

const withLabels = (rows) =>
    rows
        .slice(0, IN_APP_OPTION_LABELS.length)
        .map((row, index) => ({ label: IN_APP_OPTION_LABELS[index], text: typed(row?.text) }));

export const normalizeInAppOptions = (options, { min = PRACTICE_MIN_OPTIONS, max = PRACTICE_MAX_OPTIONS } = {}) => {
    const filled = withLabels(Array.isArray(options) ? options : []);
    const count = Math.max(min, Math.min(max, filled.length || min));
    return IN_APP_OPTION_LABELS.slice(0, count).map((label, index) => ({
        label,
        text: filled[index]?.text || '',
    }));
};

const parseChoiceKeySet = (value) =>
    text(value)
        .split(PRACTICE_PAIR_SEPARATOR)
        .map((entry) => entry.trim().toUpperCase())
        .filter(Boolean);

export const getBlankTokenIds = (questionText) => {
    const ids = [];
    const pattern = /\{\{\s*(?:blank:)?\s*([A-Za-z0-9_-]+)\s*\}\}/g;
    let match = pattern.exec(String(questionText ?? ''));
    while (match) {
        if (!ids.includes(match[1])) ids.push(match[1]);
        match = pattern.exec(String(questionText ?? ''));
    }
    return ids;
};

const toBlanksFromQuestion = (question) => {
    const stored = Array.isArray(question?.blanks) ? question.blanks : [];
    return getBlankTokenIds(question?.questionText).map((id) => ({
        id,
        accepts: (stored.find((blank) => text(blank?.id) === id)?.accepts || [])
            .map(text)
            .filter(Boolean),
    }));
};

/** A brand-new question already shows the minimum editable answer set for its type. */
export const createInAppQuestion = (questionType) => {
    switch (questionType) {
        case 'true_false':
            return { questionType, questionText: '', correctAnswer: 'true', standard: '' };
        case 'short_answer':
            return {
                questionType,
                questionText: '',
                correctAnswer: '',
                acceptableAnswers: [],
                gradingMode: 'normalized_match',
                modelAnswer: '',
                rubric: '',
                standard: ''
            };
        case 'multiple_select':
            return {
                questionType,
                questionText: '',
                options: normalizeInAppOptions([], { max: PRACTICE_MAX_OPTIONS }),
                correctAnswer: '',
                standard: ''
            };
        case 'fill_in_blank':
            return { questionType, questionText: '', blanks: [], standard: '' };
        case 'ordering':
            return { questionType, questionText: '', orderingItems: createBlankObjectiveFields(questionType).orderingItems, standard: '' };
        case 'numeric_response':
            return { questionType, questionText: '', numericRule: createBlankObjectiveFields(questionType).numericRule, standard: '' };
        case 'matching':
            return {
                questionType,
                questionText: '',
                matchingPairs: Array.from({ length: MIN_PAIRS }, () => ({ left: '', right: '' })),
                standard: ''
            };
        case 'multiple_choice':
        default:
            return {
                questionType: 'multiple_choice',
                questionText: '',
                options: normalizeInAppOptions([], { max: MULTIPLE_CHOICE_MAX_OPTIONS }),
                correctAnswer: '',
                standard: ''
            };
    }
};

const readByType = (question) => {
    const questionType = IN_APP_QUIZ_TYPES.includes(question.questionType)
        ? question.questionType
        : 'multiple_choice';

    if (questionType === 'multiple_choice') {
        return {
            questionType,
            questionText: typed(question.questionText),
            options: normalizeInAppOptions(question.options, { max: MULTIPLE_CHOICE_MAX_OPTIONS }),
            correctAnswer: text(question.correctAnswer).toUpperCase(),
            standard: text(question.standard),
        };
    }

    if (questionType === 'true_false') {
        const value = text(question.correctAnswer).toLowerCase();
        return {
            questionType,
            questionText: typed(question.questionText),
            correctAnswer: value === 'false' ? 'false' : 'true',
            standard: text(question.standard),
        };
    }

    if (questionType === 'short_answer') {
        const answers = (Array.isArray(question.acceptableAnswers)
            ? question.acceptableAnswers
            : [question.correctAnswer].filter(Boolean)
        )
            .map(text)
            .filter(Boolean);
        const rubricMode = question.gradingMode === 'rubric'
            || (!question.gradingMode && Boolean(text(question.modelAnswer) && text(question.rubric)));
        return {
            questionType,
            questionText: typed(question.questionText),
            correctAnswer: rubricMode ? text(question.modelAnswer) : answers[0] || text(question.modelAnswer),
            acceptableAnswers: answers,
            gradingMode: rubricMode ? 'rubric' : 'normalized_match',
            modelAnswer: typed(question.modelAnswer),
            rubric: typed(question.rubric),
            standard: text(question.standard),
        };
    }

    if (questionType === 'multiple_select') {
        return {
            questionType,
            questionText: typed(question.questionText),
            options: normalizeInAppOptions(question.options, { max: PRACTICE_MAX_OPTIONS }),
            correctAnswer: parseChoiceKeySet(question.correctAnswer).join(PRACTICE_PAIR_SEPARATOR),
            standard: text(question.standard),
        };
    }

    if (questionType === 'fill_in_blank') {
        return {
            questionType,
            questionText: typed(question.questionText),
            blanks: toBlanksFromQuestion(question),
            standard: text(question.standard),
        };
    }

    if (questionType === 'ordering' || questionType === 'numeric_response') {
        const { orderingItems, numericRule } = createObjectiveFields(question);
        const base = { questionType, questionText: typed(question.questionText), standard: text(question.standard) };
        if (questionType === 'numeric_response') return { ...base, numericRule };
        // The form's own rows are kept as typed; a file's column is read by createObjectiveFields.
        return { ...base, orderingItems: Array.isArray(question.orderingItems) ? question.orderingItems : orderingItems };
    }

    const matchingPairs = (Array.isArray(question.matchingPairs) ? question.matchingPairs : [])
        .map((pair) => ({ left: typed(pair?.left), right: typed(pair?.right) }));
    while (matchingPairs.length < MIN_PAIRS) matchingPairs.push({ left: '', right: '' });
    return {
        questionType: 'matching',
        questionText: typed(question.questionText),
        matchingPairs,
        standard: text(question.standard),
    };
};

/** Read a stored question (authoring or already-sanitised) into the editor shape. */
export const normalizeInAppQuestion = (question = {}) => ({
    ...readByType(question),
    ...(question.explanation ? { explanation: typed(question.explanation) } : {}),
    ...(question.instruction ? { instruction: typed(question.instruction) } : {}),
    // The reading text is kept exactly as typed, so spaces and new lines stay.
    ...(text(question.passageId) || text(question.passageText)
        ? {
            passageId: text(question.passageId),
            passageTitle: String(question.passageTitle ?? ''),
            passageText: String(question.passageText ?? ''),
        }
        : {}),
});

/** Gives one question a reading text, and keeps every question that shares it the same. */
export const updatePassage = (questions, index, patch) => {
    const current = normalizeInAppQuestion(questions[index]);
    const used = new Set(questions.map((question) => text(question?.passageId)));
    let number = index + 1;
    while (used.has(`text-${number}`)) number += 1;
    const passageId = current.passageId || `text-${number}`;
    return questions.map((question, position) => (
        position === index || text(question?.passageId) === passageId
            ? { ...normalizeInAppQuestion(question), passageId, ...patch }
            : question
    ));
};

export const removePassage = (questions, index) => questions.map((question, position) => {
    if (position !== index) return question;
    const { passageId: _id, passageTitle: _title, passageText: _text, ...rest } = normalizeInAppQuestion(question);
    return rest;
});

export const toggleMultipleChoiceAnswer = (correctAnswer, label) =>
    text(correctAnswer).toUpperCase() === label ? '' : label;

export const toggleMultipleSelectAnswer = (correctAnswer, label) => {
    const chosen = new Set(parseChoiceKeySet(correctAnswer));
    if (chosen.has(label)) chosen.delete(label);
    else chosen.add(label);
    return IN_APP_OPTION_LABELS.filter((entry) => chosen.has(entry)).join(PRACTICE_PAIR_SEPARATOR);
};

export const splitAcceptedAnswers = (value, separator = '\n') =>
    String(value ?? '')
        .split(separator)
        .map(text)
        .filter(Boolean);

const optionTexts = (options) => (Array.isArray(options) ? options : []).map((option) => text(option?.text));

/**
 * Returns null when every question can be graded, otherwise the first problem as
 * a translation key plus the 1-based question number the teacher should fix.
 */
export const getInAppQuizError = (questions = []) => {
    if (!Array.isArray(questions) || questions.length === 0) {
        return { key: 'needQuestion' };
    }

    for (let index = 0; index < questions.length; index += 1) {
        const question = questions[index];
        const number = index + 1;
        if (text(question?.questionText) === '') return { key: 'needPrompt', number };

        const type = question?.questionType;

        if (type === 'multiple_choice') {
            const texts = optionTexts(question.options).filter(Boolean);
            if (texts.length < PRACTICE_MIN_OPTIONS || texts.length > MULTIPLE_CHOICE_MAX_OPTIONS) {
                return { key: 'multipleChoiceOptions', number };
            }
            if (new Set(texts).size < texts.length) {
                return { key: 'optionsDistinct', number };
            }
            const labels = new Set((question.options || []).filter((option) => text(option?.text)).map((option) => option.label));
            if (!labels.has(text(question.correctAnswer).toUpperCase())) {
                return { key: 'needCorrectOption', number };
            }
        } else if (type === 'multiple_select') {
            const texts = optionTexts(question.options).filter(Boolean);
            if (texts.length < PRACTICE_MIN_OPTIONS || texts.length > PRACTICE_MAX_OPTIONS) {
                return { key: 'multipleSelectOptions', number };
            }
            if (new Set(texts.map((entry) => entry.toLowerCase())).size < texts.length) {
                return { key: 'optionsDistinct', number };
            }
            const labels = new Set((question.options || []).filter((option) => text(option?.text)).map((option) => option.label));
            const chosen = parseChoiceKeySet(question.correctAnswer);
            if (chosen.length === 0) return { key: 'needCorrectOption', number };
            if (chosen.some((label) => !labels.has(label))) return { key: 'needCorrectOption', number };
            if (chosen.length < 2) return { key: 'needTwoCorrect', number };
        } else if (type === 'true_false') {
            if (!['true', 'false'].includes(text(question.correctAnswer).toLowerCase())) {
                return { key: 'needCorrectOption', number };
            }
        } else if (type === 'short_answer') {
            if (question.gradingMode === 'rubric') {
                if (!text(question.modelAnswer)) return { key: 'needModelAnswer', number };
                if (!text(question.rubric)) return { key: 'needRubric', number };
            } else {
                const answers = (question.acceptableAnswers || []).map(text).filter(Boolean);
                if (answers.length === 0 && !text(question.modelAnswer)) return { key: 'needShortAnswer', number };
            }
        } else if (type === 'fill_in_blank') {
            const tokens = getBlankTokenIds(question.questionText);
            if (tokens.length === 0) return { key: 'needBlankToken', number };
            const blanks = toBlanksFromQuestion(question);
            if (blanks.some((blank) => blank.accepts.length === 0)) {
                return { key: 'needBlankAnswer', number };
            }
        } else if (type === 'matching') {
            const pairs = (question.matchingPairs || [])
                .map((pair) => ({ left: text(pair?.left), right: text(pair?.right) }))
                .filter((pair) => pair.left || pair.right);
            if (pairs.length < MIN_PAIRS) return { key: 'needPairs', number };
            if (pairs.some((pair) => !pair.left || !pair.right)) return { key: 'incompletePair', number };
        } else if (type === 'ordering') {
            const items = (question.orderingItems || []).map((item) => text(item?.text)).filter(Boolean);
            if (items.length < PRACTICE_MIN_ORDER_ITEMS || items.length > PRACTICE_MAX_ORDER_ITEMS) {
                return { key: 'needSteps', number, min: PRACTICE_MIN_ORDER_ITEMS, max: PRACTICE_MAX_ORDER_ITEMS };
            }
            if (new Set(items.map((item) => item.toLowerCase())).size < items.length) return { key: 'stepsDistinct', number };
        } else if (type === 'numeric_response') {
            if (getObjectiveDraftErrorKey(type, question)) return { key: 'needNumber', number };
        } else {
            return { key: 'unsupportedType', number };
        }
    }

    return null;
};
