import { parseCsv } from '../../../../utils/questionImportCsv.js';
import { PRACTICE_MAX_OPTIONS, PRACTICE_MIN_OPTIONS } from '../../../../constants/practiceQuestionTypes.js';
import { shareImportedPassages } from '../../../../utils/questionPassages.js';
import {
    IN_APP_OPTION_LABELS,
    MAX_IN_APP_QUESTIONS,
    getBlankTokenIds,
    normalizeInAppQuestion
} from './inAppQuizQuestions.js';

export const MAX_IMPORT_FILE_BYTES = 1024 * 1024;

const MULTIPLE_CHOICE_MAX_OPTIONS = 4;
const MIN_PAIRS = 2;
const PAIR_SEPARATOR = '|';
const MATCH_SEPARATOR = '::';
const ANSWER_VARIANT_SEPARATOR = '~';
const ACCEPTED_ANSWER_HEADERS = [
    'accepted_answers',
    'accepted_answer',
    'acceptable_answers',
    'acceptable_answer',
    'answers',
    'answer'
];
const MAX_OPTION_LENGTH = 500;
const MAX_QUESTION_LENGTH = 2000;

/** Thrown with a translation code; the editor renders it under inAppQuiz.csv.errors. */
export class InAppQuizCsvError extends Error {
    constructor(code, params = {}) {
        super(code);
        this.name = 'InAppQuizCsvError';
        this.code = code;
        this.params = params;
    }
}

const TYPE_ALIASES = {
    multiple_choice: 'multiple_choice',
    multiplechoice: 'multiple_choice',
    single_choice: 'multiple_choice',
    mcq: 'multiple_choice',
    mc: 'multiple_choice',
    choice: 'multiple_choice',
    true_false: 'true_false',
    truefalse: 'true_false',
    true_or_false: 'true_false',
    tf: 'true_false',
    boolean: 'true_false',
    short_answer: 'short_answer',
    shortanswer: 'short_answer',
    sa: 'short_answer',
    text: 'short_answer',
    multiple_select: 'multiple_select',
    multi_select: 'multiple_select',
    multipleselect: 'multiple_select',
    multiselect: 'multiple_select',
    select_all: 'multiple_select',
    selectall: 'multiple_select',
    checkboxes: 'multiple_select',
    fill_in_blank: 'fill_in_blank',
    fill_in_the_blank: 'fill_in_blank',
    fillintheblank: 'fill_in_blank',
    fillblank: 'fill_in_blank',
    fitb: 'fill_in_blank',
    blanks: 'fill_in_blank',
    matching: 'matching',
    match: 'matching',
    pairs: 'matching',
    pair: 'matching'
};

const TRUE_VALUES = ['true', '1', 'yes', 'صح', 'صحيح'];
const FALSE_VALUES = ['false', '0', 'no', 'خطأ', 'خطا'];

const normalizeHeader = (value) => String(value || '')
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');

const normalizeKey = (value) => String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');

const escapeCell = (value) => {
    const text = String(value ?? '');
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

const toCsv = (rows) =>
    `\uFEFF${rows.map((row) => row.map(escapeCell).join(',')).join('\r\n')}\r\n`;

const splitList = (value, separator = PAIR_SEPARATOR) =>
    String(value || '')
        .split(separator)
        .map((entry) => entry.trim())
        .filter(Boolean);

const splitOptions = (value) => splitList(value, PAIR_SEPARATOR);

/**
 * A sample file the AI can be pointed at: one row per question type. The last
 * column (`standard`) is optional and holds a standard code; the server matches
 * it against the class's subject and grade so a typo is reported, never guessed.
 */
export const buildInAppQuizQuestionCsvTemplate = () => toCsv([
    ['question_type', 'question_text', 'options', 'correct_answer', 'accepted_answers', 'blank_answers', 'matching_pairs', 'model_answer', 'rubric', 'grading_mode', 'standard', 'passage_id', 'passage_title', 'passage_text'],
    ['multiple_choice', 'Which word is a noun?', 'run|table|happy', 'B', '', '', '', '', '', '', '', '', '', ''],
    ['true_false', 'The sky is blue.', '', 'True', '', '', '', '', '', '', '', '', '', ''],
    ['short_answer', 'Name the capital of France.', '', '', 'Paris~the capital of France', '', '', '', '', 'normalized_match', '', '', '', ''],
    ['multiple_select', 'Tick the even numbers.', '2|3|4|5', 'A|C', '', '', '', '', '', '', '', '', '', ''],
    ['fill_in_blank', 'The capital of France is {{b1}}.', '', '', '', 'b1::Paris~the capital of France', '', '', '', '', '', '', '', ''],
    ['matching', 'Match each country to its capital.', '', '', '', '', 'France::Paris|Japan::Tokyo', '', '', '', '', '', '', '']
]);

const readOptions = (get, rowNumber, min, max) => {
    const labeled = ['option_a', 'option_b', 'option_c', 'option_d', 'option_e', 'option_f']
        .map((name) => get(name));
    const values = labeled.some(Boolean) ? labeled.filter(Boolean) : splitOptions(get('options'));
    if (values.length < min || values.length > max) {
        throw new InAppQuizCsvError('optionsRange', { row: rowNumber, min, max });
    }
    if (values.some((option) => option.length > MAX_OPTION_LENGTH)) {
        throw new InAppQuizCsvError('optionTooLong', { row: rowNumber, max: MAX_OPTION_LENGTH });
    }
    if (new Set(values.map((option) => option.toLowerCase())).size < values.length) {
        throw new InAppQuizCsvError('duplicateOptions', { row: rowNumber });
    }
    return values;
};

/**
 * The answer may be a letter (A, B, ...) or the option text itself; both become
 * the positional label the editor uses.
 */
const answerLabel = (raw, options, rowNumber) => {
    const answer = String(raw || '').trim();
    const letter = answer.toUpperCase();
    const labels = IN_APP_OPTION_LABELS.slice(0, options.length);
    if (labels.includes(letter)) return letter;
    const index = options.findIndex((option) => option.toLowerCase() === answer.toLowerCase());
    if (!answer || index < 0) {
        throw new InAppQuizCsvError('badCorrect', { row: rowNumber });
    }
    return IN_APP_OPTION_LABELS[index];
};

const readMatchingPairs = (raw, rowNumber) => {
    const pairs = splitList(raw, PAIR_SEPARATOR).map((entry) => {
        const [left, right, ...rest] = entry.split(MATCH_SEPARATOR).map((part) => part.trim());
        if (!left || !right || rest.length > 0) {
            throw new InAppQuizCsvError('incompletePair', { row: rowNumber });
        }
        return { left, right };
    });
    if (pairs.length < MIN_PAIRS) {
        throw new InAppQuizCsvError('needPairs', { row: rowNumber, min: MIN_PAIRS });
    }
    return pairs;
};

const readBlanks = (raw, questionText, rowNumber) => {
    const tokens = getBlankTokenIds(questionText);
    if (tokens.length === 0) {
        throw new InAppQuizCsvError('missingBlankToken', { row: rowNumber });
    }
    const answers = new Map();
    splitList(raw, PAIR_SEPARATOR).forEach((entry) => {
        const [id, ...rest] = entry.split(MATCH_SEPARATOR);
        const accepts = splitList(rest.join(MATCH_SEPARATOR), ANSWER_VARIANT_SEPARATOR);
        const key = String(id || '').trim();
        if (!key || accepts.length === 0) {
            throw new InAppQuizCsvError('missingBlankAnswer', { row: rowNumber });
        }
        answers.set(key, accepts);
    });
    return tokens.map((id) => {
        if (!answers.has(id)) {
            throw new InAppQuizCsvError('missingBlankAnswer', { row: rowNumber, id });
        }
        return { id, accepts: answers.get(id) };
    });
};

export const parseInAppQuizQuestionCsv = (csvText) => {
    const records = parseCsv(String(csvText || ''));
    if (records.length === 0) throw new InAppQuizCsvError('noRows');

    const headers = records[0].map(normalizeHeader);
    if (headers.some((header) => !header)) {
        throw new InAppQuizCsvError('missingHeaders', { columns: '?' });
    }
    const questionColumn = headers.includes('question_text')
        ? 'question_text'
        : headers.includes('question')
            ? 'question'
            : null;
    const typeColumn = headers.includes('question_type')
        ? 'question_type'
        : headers.includes('type')
            ? 'type'
            : null;
    const missing = [
        ...(questionColumn ? [] : ['question_text']),
        ...(typeColumn ? [] : ['question_type'])
    ];
    if (missing.length > 0) {
        throw new InAppQuizCsvError('missingHeaders', { columns: missing.join(', ') });
    }

    const dataRecords = records.slice(1);
    if (dataRecords.length === 0) throw new InAppQuizCsvError('noRows');
    if (dataRecords.length > MAX_IN_APP_QUESTIONS) {
        throw new InAppQuizCsvError('tooManyRows', { max: MAX_IN_APP_QUESTIONS });
    }

    const get = (record, name) => {
        const index = headers.indexOf(name);
        return index < 0 ? '' : String(record[index] ?? '').trim();
    };

    const questions = dataRecords.map((record, index) => {
        const rowNumber = index + 2;
        const cell = (name) => get(record, name);
        const questionText = cell(questionColumn);
        // Optional: a standard code matched against the class's subject and grade.
        const standardCode = cell('standard') || cell('standard_code') || cell('standard_id');
        const rawType = normalizeKey(cell(typeColumn));

        if (!rawType) {
            throw new InAppQuizCsvError('missingType', { row: rowNumber });
        }
        const questionType = TYPE_ALIASES[rawType];
        if (!questionType) {
            throw new InAppQuizCsvError('badType', { row: rowNumber, type: rawType });
        }
        if (!questionText) {
            throw new InAppQuizCsvError('missingQuestion', { row: rowNumber });
        }
        if (questionText.length > MAX_QUESTION_LENGTH) {
            throw new InAppQuizCsvError('questionTooLong', { row: rowNumber, max: MAX_QUESTION_LENGTH });
        }

        if (questionType === 'multiple_choice') {
            const options = readOptions(cell, rowNumber, PRACTICE_MIN_OPTIONS, MULTIPLE_CHOICE_MAX_OPTIONS);
            const correctAnswer = answerLabel(cell('correct_answer'), options, rowNumber);
            return normalizeInAppQuestion({
                questionType,
                questionText,
                options: options.map((text) => ({ text })),
                correctAnswer,
                standard: standardCode
            });
        }

        if (questionType === 'multiple_select') {
            const options = readOptions(cell, rowNumber, PRACTICE_MIN_OPTIONS, PRACTICE_MAX_OPTIONS);
            const labels = String(cell('correct_answer') || '')
                .split(/[|,]/)
                .map((entry) => entry.trim())
                .filter(Boolean)
                .map((entry) => answerLabel(entry, options, rowNumber));
            if (labels.length === 0) {
                throw new InAppQuizCsvError('badCorrect', { row: rowNumber });
            }
            return normalizeInAppQuestion({
                questionType,
                questionText,
                options: options.map((text) => ({ text })),
                correctAnswer: [...new Set(labels)].join(PAIR_SEPARATOR),
                standard: standardCode
            });
        }

        if (questionType === 'true_false') {
            const answer = String(cell('correct_answer') || '').trim().toLowerCase();
            if (!TRUE_VALUES.includes(answer) && !FALSE_VALUES.includes(answer)) {
                throw new InAppQuizCsvError('badCorrect', { row: rowNumber });
            }
            return normalizeInAppQuestion({
                questionType,
                questionText,
                correctAnswer: TRUE_VALUES.includes(answer) ? 'true' : 'false',
                standard: standardCode
            });
        }

        if (questionType === 'short_answer') {
            const raw = ACCEPTED_ANSWER_HEADERS.map((name) => cell(name)).find(Boolean)
                || cell('correct_answer');
            const answers = splitList(raw, ANSWER_VARIANT_SEPARATOR);
            const modelAnswer = cell('model_answer');
            const rubric = cell('rubric');
            const rubricMode = normalizeKey(cell('grading_mode')) === 'rubric'
                || (answers.length === 0 && Boolean(modelAnswer || rubric));
            if (rubricMode) {
                if (!modelAnswer) throw new InAppQuizCsvError('missingModelAnswer', { row: rowNumber });
                if (!rubric) throw new InAppQuizCsvError('missingRubric', { row: rowNumber });
                return normalizeInAppQuestion({
                    questionType,
                    questionText,
                    gradingMode: 'rubric',
                    modelAnswer,
                    rubric,
                    standard: standardCode
                });
            }
            if (answers.length === 0) throw new InAppQuizCsvError('missingAnswer', { row: rowNumber });
            return normalizeInAppQuestion({
                questionType,
                questionText,
                gradingMode: 'normalized_match',
                acceptableAnswers: [...new Set(answers)],
                correctAnswer: answers[0],
                standard: standardCode
            });
        }

        if (questionType === 'fill_in_blank') {
            return normalizeInAppQuestion({
                questionType,
                questionText,
                blanks: readBlanks(cell('blank_answers'), questionText, rowNumber),
                standard: standardCode
            });
        }

        return normalizeInAppQuestion({
            questionType: 'matching',
            questionText,
            matchingPairs: readMatchingPairs(cell('matching_pairs'), rowNumber),
            standard: standardCode
        });
    });
    return shareImportedPassages(questions.map((question, index) => {
        const passageId = get(dataRecords[index], 'passage_id');
        const passageText = get(dataRecords[index], 'passage_text');
        if (!passageId && !passageText) return question;
        return {
            ...question,
            passageId: passageId || `text-${index + 1}`,
            passageTitle: get(dataRecords[index], 'passage_title'),
            passageText
        };
    }));
};
