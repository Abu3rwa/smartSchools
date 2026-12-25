import {
    findOption,
    findOptions,
    readBlankPrompt,
    readOptionColumns,
    readPairColumn,
    readQuestionTable,
    readQuestionType,
    readTrueFalse
} from '../../../../utils/questionCsvTable.js';
import { PRACTICE_MAX_OPTIONS, PRACTICE_MIN_OPTIONS } from '../../../../constants/practiceQuestionTypes.js';
import { shareImportedPassages } from '../../../../utils/questionPassages.js';
import {
    IN_APP_OPTION_LABELS,
    MAX_IN_APP_QUESTIONS,
    getBlankTokenIds,
    getInAppQuizError,
    normalizeInAppQuestion
} from './inAppQuizQuestions.js';

export const MAX_IMPORT_FILE_BYTES = 1024 * 1024;

const MULTIPLE_CHOICE_MAX_OPTIONS = 4;
const MIN_PAIRS = 2;
const PAIR_SEPARATOR = '|';
const MATCH_SEPARATOR = '::';
const ANSWER_VARIANT_SEPARATOR = '~';
const MAX_OPTION_LENGTH = 500;
const MAX_QUESTION_LENGTH = 12000;
const MAX_PASSAGE_LENGTH = 12000;

/** Thrown with a translation code; the editor renders it under inAppQuiz.csv.errors. */
export class InAppQuizCsvError extends Error {
    constructor(code, params = {}) {
        super(code);
        this.name = 'InAppQuizCsvError';
        this.code = code;
        this.params = params;
    }
}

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

/**
 * A sample file the AI can be pointed at: every question type, and two questions
 * about one text. The text is written once and named again by its passage_id.
 * `standard` is optional and holds a standard code; the server matches it
 * against the class's subject and grade so a typo is reported, never guessed.
 */
const TEMPLATE_COLUMNS = [
    'question_type', 'question_text', 'options', 'correct_answer', 'accepted_answers', 'blank_answers', 'matching_pairs',
    'ordering_items', 'numeric_rule', 'model_answer', 'rubric', 'grading_mode', 'explanation', 'standard',
    'passage_id', 'passage_title', 'passage_text'
];

const TEMPLATE_ROWS = [
    { question_type: 'multiple_choice', question_text: 'Which word is a noun?', options: 'run|table|happy', correct_answer: 'B', explanation: 'A table is a thing, so it is a noun.' },
    { question_type: 'true_false', question_text: 'The sky is blue.', correct_answer: 'True' },
    { question_type: 'short_answer', question_text: 'Name the capital of France.', accepted_answers: 'Paris~the capital of France', grading_mode: 'normalized_match' },
    { question_type: 'multiple_select', question_text: 'Tick the even numbers.', options: '2|3|4|5', correct_answer: 'A|C' },
    { question_type: 'fill_in_blank', question_text: 'The capital of France is {{b1}}.', blank_answers: 'b1::Paris~the capital of France' },
    { question_type: 'matching', question_text: 'Match each country to its capital.', matching_pairs: 'France::Paris|Japan::Tokyo' },
    { question_type: 'ordering', question_text: 'Put the parts of the day in order.', ordering_items: 'Morning>Afternoon>Night' },
    { question_type: 'numeric_response', question_text: 'A rectangle is 7 cm long and 4 cm wide. What is its perimeter?', numeric_rule: 'exact::22|unit::cm' },
    {
        question_type: 'multiple_choice',
        question_text: 'In paragraph 2, why did the keeper stay?',
        options: 'To keep the light burning|To wait for a ship|To hide from the rain',
        correct_answer: 'A',
        passage_id: 'lighthouse',
        passage_title: 'The Last Light',
        passage_text: 'The storm hit the lighthouse at night.\n\nThe keeper stayed. The ships needed his light.'
    },
    { question_type: 'true_false', question_text: 'The storm came in the morning.', correct_answer: 'False', passage_id: 'lighthouse' }
];

export const buildInAppQuizQuestionCsvTemplate = () => toCsv([
    TEMPLATE_COLUMNS,
    ...TEMPLATE_ROWS.map((row) => TEMPLATE_COLUMNS.map((column) => row[column] || ''))
]);

// In multiple choice, a capital letter can be the only difference: "the cat" or "The cat".
const readOptions = (record, rowNumber, min, max, { sameCase = false } = {}) => {
    const columns = readOptionColumns(record);
    const values = columns.filter(Boolean);
    if (values.length < min || values.length > max) {
        throw new InAppQuizCsvError('optionsRange', { row: rowNumber, min, max });
    }
    if (values.some((option) => option.length > MAX_OPTION_LENGTH)) {
        throw new InAppQuizCsvError('optionTooLong', { row: rowNumber, max: MAX_OPTION_LENGTH });
    }
    if (new Set(values.map((option) => (sameCase ? option : option.toLowerCase()))).size < values.length) {
        throw new InAppQuizCsvError('duplicateOptions', { row: rowNumber });
    }
    // An empty column is skipped, so a letter is matched to its column first.
    const labelAt = (position) => IN_APP_OPTION_LABELS[columns.slice(0, position).filter(Boolean).length];
    return { options: values.map((value) => ({ text: value })), columns, labelAt };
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
    const entries = splitList(raw, PAIR_SEPARATOR);
    // Answers without names follow the order of the blanks.
    const named = entries.some((entry) => entry.includes(MATCH_SEPARATOR));
    entries.forEach((entry, position) => {
        const [id, ...rest] = named ? entry.split(MATCH_SEPARATOR) : [tokens[position], entry];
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
    const { headers, records, isBroken, hasColumn } = readQuestionTable(csvText);
    if (headers.length === 0) throw new InAppQuizCsvError('noRows');
    if (isBroken) throw new InAppQuizCsvError('brokenQuote');
    const missing = ['question_text', 'question_type'].filter((name) => !hasColumn(name));
    if (missing.length > 0) {
        throw new InAppQuizCsvError('missingHeaders', { columns: missing.join(', ') });
    }
    if (records.length === 0) throw new InAppQuizCsvError('noRows');
    if (records.length > MAX_IN_APP_QUESTIONS) {
        throw new InAppQuizCsvError('tooManyRows', { max: MAX_IN_APP_QUESTIONS });
    }

    const readQuestion = (cell, rowNumber) => {
        const rawType = cell('question_type');
        // Optional: a standard code matched against the class's subject and grade.
        const standardCode = cell('standard');
        if (!rawType) {
            throw new InAppQuizCsvError('missingType', { row: rowNumber });
        }
        const questionType = readQuestionType(rawType);
        if (!questionType) {
            throw new InAppQuizCsvError('badType', { row: rowNumber, type: rawType });
        }
        const questionText = questionType === 'fill_in_blank'
            ? readBlankPrompt(cell('question_text'))
            : cell('question_text');
        if (!questionText) {
            throw new InAppQuizCsvError('missingQuestion', { row: rowNumber });
        }
        if (questionText.length > MAX_QUESTION_LENGTH) {
            throw new InAppQuizCsvError('questionTooLong', { row: rowNumber, max: MAX_QUESTION_LENGTH });
        }

        if (questionType === 'multiple_choice') {
            const { options, columns, labelAt } = readOptions(cell, rowNumber, PRACTICE_MIN_OPTIONS, MULTIPLE_CHOICE_MAX_OPTIONS, { sameCase: true });
            const position = findOption(cell('correct_answer'), columns);
            if (position < 0) throw new InAppQuizCsvError('badCorrect', { row: rowNumber });
            return normalizeInAppQuestion({
                questionType,
                questionText,
                options,
                correctAnswer: labelAt(position),
                standard: standardCode
            });
        }

        if (questionType === 'multiple_select') {
            const { options, columns, labelAt } = readOptions(cell, rowNumber, PRACTICE_MIN_OPTIONS, PRACTICE_MAX_OPTIONS);
            const positions = findOptions(cell('correct_answer'), columns);
            if (positions.length === 0) throw new InAppQuizCsvError('badCorrect', { row: rowNumber });
            if (positions.length === 1) throw new InAppQuizCsvError('needTwoCorrect', { row: rowNumber });
            return normalizeInAppQuestion({
                questionType,
                questionText,
                options,
                correctAnswer: positions.map(labelAt).join(PAIR_SEPARATOR),
                standard: standardCode
            });
        }

        if (questionType === 'true_false') {
            const isTrue = readTrueFalse(cell('correct_answer'));
            if (isTrue === null) throw new InAppQuizCsvError('badCorrect', { row: rowNumber });
            return normalizeInAppQuestion({
                questionType,
                questionText,
                correctAnswer: isTrue ? 'true' : 'false',
                standard: standardCode
            });
        }

        if (questionType === 'short_answer') {
            const raw = cell('accepted_answers') || cell('correct_answer');
            const answers = splitList(raw, ANSWER_VARIANT_SEPARATOR);
            const modelAnswer = cell('model_answer');
            const rubric = cell('rubric');
            const rubricMode = cell('grading_mode').toLowerCase() === 'rubric'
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
                blanks: readBlanks(
                    cell('blank_answers') || cell('accepted_answers') || cell('correct_answer'),
                    questionText,
                    rowNumber
                ),
                standard: standardCode
            });
        }

        if (questionType === 'ordering' || questionType === 'numeric_response') {
            const column = questionType === 'ordering' ? 'ordering_items' : 'numeric_rule';
            const question = normalizeInAppQuestion({
                questionType,
                questionText,
                [column]: cell(column) || cell('correct_answer'),
                standard: standardCode
            });
            const problem = getInAppQuizError([question]);
            if (problem) throw new InAppQuizCsvError(problem.key, { ...problem, row: rowNumber });
            return question;
        }

        return normalizeInAppQuestion({
            questionType: 'matching',
            questionText,
            matchingPairs: readMatchingPairs(
                readPairColumn(cell('matching_pairs') || cell('correct_answer')),
                rowNumber
            ),
            standard: standardCode
        });
    };

    return shareImportedPassages(records.map((cell, index) => {
        const question = readQuestion(cell, index + 2);
        const passageId = cell('passage_id');
        const passageText = cell('passage_text');
        if (passageText.length > MAX_PASSAGE_LENGTH) {
            throw new InAppQuizCsvError('passageTooLong', { row: index + 2, max: MAX_PASSAGE_LENGTH });
        }
        const explanation = cell('explanation');
        const instruction = cell('instruction');
        return {
            ...question,
            ...(explanation ? { explanation } : {}),
            ...(instruction ? { instruction } : {}),
            ...(passageId || passageText
                ? { passageId, passageTitle: cell('passage_title'), passageText }
                : {})
        };
    }));
};
