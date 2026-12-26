// Reads the one SkillPath CSV. Old files, with the old headings, still open:
// every heading the app has ever used is read as the column it means today.
import { parseCsvRecords, toCsv } from '../../utils/vocabCsv.js';

export const CSV_COLUMNS = Object.freeze([
    'question', 'type', 'option_1', 'option_2', 'option_3', 'option_4', 'option_5', 'option_6',
    'answer', 'standard', 'passage', 'hint', 'explanation', 'instruction'
]);
export const CSV_LIMITS = Object.freeze({ maxQuestions: 2000, maxBytes: 5 * 1024 * 1024 });

const LETTERS = ['a', 'b', 'c', 'd', 'e', 'f'];
const QUESTION_HEADINGS = ['question', 'question_text', 'prompt'];
const INSTRUCTION_HEADINGS = ['instruction', 'instructions'];
const TYPE_HEADINGS = ['type', 'question_type'];
const STANDARD_HEADINGS = ['standard', 'standard_code', 'standard_codes', 'standards'];
const PASSAGE_HEADINGS = ['passage', 'passage_text'];
const ANSWER_HEADINGS = ['matching_pairs', 'ordering_items', 'numeric_rule', 'blank_answers', 'correct_option', 'correct_answer', 'answer', 'correct'];

export class CsvFileError extends Error {
    constructor(code, message) {
        super(message);
        this.name = 'CsvFileError';
        this.status = 400;
        this.code = code;
    }
}

const text = (value) => String(value ?? '').trim();
const first = (data, headings) => {
    for (const heading of headings) if (text(data[heading])) return text(data[heading]);
    return '';
};

// Spreadsheets keep empty option columns, so "3" may mean the third column
// and not the third filled option. The answer is kept as the option's words.
const answerByPosition = (answer, columns) => {
    const parts = answer.split('|').map((part) => part.trim()).filter(Boolean);
    const words = parts.map((part) => {
        const letter = part.match(/^([A-Fa-f])[).]?$/);
        const position = letter ? LETTERS.indexOf(letter[1].toLowerCase()) : /^[1-6]$/.test(part) ? Number(part) - 1 : -1;
        return position >= 0 ? columns[position] || '' : '';
    });
    return words.length > 0 && words.every(Boolean) ? words.join('|') : answer;
};

// The instruction is the first line of the question. Matching looks at letters
// and digits only, so a question uploaded before with both on one line is
// still the same question.
const withInstruction = (instruction, question) => {
    const line = instruction.replace(/\s+/g, ' ');
    return line && question ? `${line}\n${question}` : question;
};

const rowFromRecord = (data, { positional }) => {
    const numbered = Array.from({ length: 6 }, (_, index) => text(data[`option_${index + 1}`]) || text(data[`option_${LETTERS[index]}`]));
    const columns = numbered.some(Boolean) ? numbered : text(data.options).split('|').map((part) => part.trim());
    const options = columns.filter(Boolean);
    let answer = first(data, ANSWER_HEADINGS);
    if (options.length > 0) {
        const isOption = options.some((option) => option.toLowerCase() === answer.toLowerCase());
        if (text(data.correct_option) || positional || !isOption) answer = answerByPosition(answer, columns);
    }
    // Practice files name their blanks: "b1::went".
    if (text(data.blank_answers) && answer.split('::').length === 2) answer = answer.replace(/^[A-Za-z]\w*::/, '');
    const more = text(data.accepted_answers).split(/[;~|]/).map((part) => part.trim()).filter(Boolean);
    if (more.length > 0 && options.length === 0 && answer) answer = [answer, ...more].join('~');
    return {
        type: first(data, TYPE_HEADINGS).toLowerCase(),
        prompt: withInstruction(first(data, INSTRUCTION_HEADINGS), first(data, QUESTION_HEADINGS)),
        options,
        answer,
        standardText: first(data, STANDARD_HEADINGS).split(/[;|]/)[0].trim(),
        passage: [text(data.passage_title), first(data, PASSAGE_HEADINGS)].filter(Boolean).join('\n'),
        passageId: text(data.passage_id),
        hasText: Boolean(first(data, PASSAGE_HEADINGS)),
        hint: text(data.hint),
        explanation: text(data.explanation)
    };
};

export const parseQuestionCsv = (content) => {
    const source = String(content ?? '');
    if (Buffer.byteLength(source, 'utf8') > CSV_LIMITS.maxBytes) throw new CsvFileError('FILE_TOO_LARGE', 'This file is larger than 5 MB.');
    // An AI chat often wraps the file in a code block.
    const unwrapped = source.replace(/^\uFEFF/, '').replace(/^\s*```[a-z]*\r?\n/i, '').replace(/\r?\n```\s*$/, '');
    let records;
    try {
        records = parseCsvRecords(unwrapped);
    } catch {
        throw new CsvFileError('FILE_BROKEN', 'A quotation mark in this file is never closed.');
    }
    if (records.length === 0) throw new CsvFileError('FILE_EMPTY', 'This file is empty.');
    const headings = records[0].cells.map((heading) => heading.trim().toLowerCase().replace(/[\s-]+/g, '_'));
    if (!headings.some((heading) => QUESTION_HEADINGS.includes(heading))) {
        throw new CsvFileError('NO_QUESTION_COLUMN', 'The first row needs a column called question.');
    }
    if (records.length === 1) throw new CsvFileError('FILE_EMPTY', 'This file has no questions.');
    if (records.length - 1 > CSV_LIMITS.maxQuestions) {
        throw new CsvFileError('TOO_MANY_QUESTIONS', `This file has more than ${CSV_LIMITS.maxQuestions} questions.`);
    }
    const positional = headings.includes('correct_option') || headings.includes('option_a')
        || (headings.includes('prompt') && headings.includes('correct_answer'));
    const passages = new Map();
    const rows = records.slice(1).map((record) => {
        const data = Object.fromEntries(headings.map((heading, index) => [heading, record.cells[index] ?? '']));
        const row = rowFromRecord(data, { positional });
        // A passage may be written once and named again by its id.
        if (row.passageId && row.hasText && !passages.has(row.passageId)) passages.set(row.passageId, row.passage);
        return { line: record.line, ...row };
    });
    return rows.map(({ passageId, hasText, ...row }) => (
        hasText ? row : { ...row, passage: passages.get(passageId) || row.passage }
    ));
};

const EXAMPLES = [
    ['Which word is a noun?', '', 'run', 'desk', 'happy', '', '', '', 'desk', 'A noun names a person, place or thing.', 'Desk is a thing, so it is a noun.', ''],
    ['A pronoun can take the place of a noun.', '', '', '', '', '', '', '', 'true', '', 'We use words like he, she and it in place of a noun.', ''],
    ['The plural of child is ___.', '', '', '', '', '', '', '', 'children', 'This word does not end in -s.', 'Child has a special plural: children.', 'Write the plural form.'],
    ['Match each word to its opposite.', '', '', '', '', '', '', '', 'big::small|hot::cold|fast::slow', '', '', ''],
    ['Put the parts of a day in order.', '', '', '', '', '', '', '', 'morning > afternoon > night', '', '', '']
];

/** The template a teacher can fill in by hand, with one of their own standards in it. */
export const buildQuestionTemplate = (standards = []) => {
    const rows = EXAMPLES.map((example, index) => {
        const code = standards.length > 0 ? standards[index % standards.length].code : '';
        // The columns after the answer: standard, passage, hint, explanation, instruction.
        return [...example.slice(0, 9), code, '', ...example.slice(9)];
    });
    return `\uFEFF${toCsv(CSV_COLUMNS, rows)}\r\n`;
};

/** One short prompt for any AI chat: the grade, subject, standards and file format. */
export const buildQuestionPrompt = ({ subjectName, grade, standards = [], count = 20 }) => [
    `Write ${count} practice questions for Grade ${grade} ${subjectName}. The students are learning English, so use short, clear sentences.`,
    '',
    'Give me one CSV file with exactly these columns:',
    CSV_COLUMNS.join(','),
    '',
    'Rules:',
    '- question, answer and standard are needed on every row. Leave type empty.',
    '- instruction says what to do in one short sentence, like: Choose the right word. Then question holds only the sentence or text to work on. Leave instruction empty when the question is clear by itself.',
    '- standard must be one code from the list below, copied exactly. Never write a code in the question, hint or explanation.',
    '- Choices: write them in option_1 to option_6, and copy the right one into answer. If two or more are right, put | between them.',
    '- True or false: leave the options empty and write true or false in answer.',
    '- One missing word: write ___ in the question. Put ~ between other spellings you accept.',
    '- A number: write the number. For any number between two numbers, write 10~20.',
    '- Matching: write term::match with | between the pairs. Order: write the steps in the right order with > between them.',
    '- hint helps without giving the answer. explanation says in one short sentence why the answer is right.',
    '- passage holds a short text only when the question needs one.',
    '- Mix the kinds of questions. Do not repeat a question.',
    '',
    'Standards:',
    ...standards.map((standard) => `${standard.code}: ${standard.name}`)
].join('\n');
