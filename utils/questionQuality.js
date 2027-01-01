/**
 * One rule for whether a question is worth asking a student. It is used when
 * questions are written, imported, edited, picked from ready ones and sent, so
 * a stock question that tests the standard's code can never reach a student.
 */

export const QUESTION_PROBLEMS = Object.freeze({
    STANDARD_CODE: 'standard_code',
    STOCK_WORDING: 'stock_wording',
    NO_QUESTION: 'no_question'
});

const PROBLEM_MESSAGES = {
    [QUESTION_PROBLEMS.STANDARD_CODE]: 'it shows a standard code. Use plain words for the skill',
    [QUESTION_PROBLEMS.STOCK_WORDING]: 'it uses stock wording that does not test the skill',
    [QUESTION_PROBLEMS.NO_QUESTION]: 'it gives directions but asks nothing'
};

const CODE_PATTERNS = [
    /\b(?:CCSS|NGSS|TEKS)\b/i,
    /\b(?:ELA|MATH|SCI|SS)(?:-LITERACY)?[.-](?=[\w.-]*\d)\w+(?:[.-]\w+)+/i,
    /\b(?:RL|RI|RF|RH|RST|WHST|SL|W|L)\.(?:K|\d{1,2}(?:-\d{1,2})?)\.\d{1,2}(?:\.?[a-z])?\b/,
    /\b(?:K|\d{1,2})\.(?:OA|NBT|NF|MD|RP|NS|EE|SP|G|F)\.(?:[A-Z]\.)?\d{1,2}\b/,
    /\b(?:K|\d|MS|HS)-(?:PS|LS|ESS|ETS)\d-\d\b/
];

// Written by a generator that was removed on 2026-10-23; its questions are still stored.
const STOCK_STEMS = [
    /best matches the key idea in\b/i,
    /means students should ignore evidence\b/i,
    /best evidence-based interpretation of\b/i,
    /best matches the standard\b/i,
    /interpretation of the standard\b/i,
    /connection between the standard and the topic\b/i,
    /^solve this standards-aligned question\b/i
];

const STOCK_ANSWERS = [
    /^an unrelated detail from a different .*topic$/i,
    /^a detail from another .*topic$/i,
    /^a statement that is too broad (?:and does not match the standard|for this standard)$/i,
    /^a statement missing the main concept$/i,
    /^a partially correct idea that misses the (?:core|key) concept$/i,
    /^a detail that does not address the standard directly$/i,
    /^an opinion not tied to the required concept$/i,
    /^a vague statement without (?:standard alignment|enough evidence)$/i,
    /^a common mistake that does not match the standard$/i,
    /^an incorrect interpretation of the main idea$/i,
    /^a response that ignores the required rule$/i,
    /^alternative option(?: \d+)?$/i,
    /^a strong answer explains how .+ connects to .+$/i
];

const STOCK_TRUE_STEM = /^true or false: .+ focuses on .+/i;
const STOCK_TRUE_EXPLANATION = /^this is true because .+ centers on .+/i;

const DIRECTIONS_ONLY = /^(?:please )?(?:read|look at|study|review|think about|consider) (?:the |this |these |each )?(?:following |next )?(?:\w+ ){0,2}?(?:sentences?|passages?|texts?|paragraphs?|stor(?:y|ies)|poems?|questions?|statements?|words?|pictures?|charts?|tables?|below)(?: below)?(?: (?:carefully|closely|again))?\s*[.:!]?$/i;

const text = (value) => String(value ?? '').trim();
const sentence = (value) => text(value).replace(/[.!]+$/, '');

export const questionKey = (value) => text(value).toLowerCase().replace(/\s+/g, ' ');

const optionTexts = (question) => (Array.isArray(question?.options) ? question.options : [])
    .map((option) => text(option && typeof option === 'object' ? option.text : option));

/** Students never see standard codes, in any wording a teacher or the AI writes. */
export const showsCode = (value, standardCode) => {
    if (CODE_PATTERNS.some((pattern) => pattern.test(value))) return true;
    const code = text(standardCode).toLowerCase();
    return code.length >= 4 && /\d/.test(code) && value.toLowerCase().includes(code);
};

/** A title or skill tag with the standard's code taken out, for text shown beside a question. */
export const withoutCode = (value, standardCode) => {
    const code = text(standardCode);
    const source = text(value);
    if (code.length < 4 || !/\d/.test(code)) return source;
    const escaped = code.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (!new RegExp(escaped, 'i').test(source)) return source;
    return source
        .replace(new RegExp(escaped, 'gi'), ' ')
        .replace(/\(\s*\)|\[\s*\]/g, ' ')
        .replace(/\s+/g, ' ')
        .replace(/^[\s:;,.·|–—-]+|[\s:;,·|–—-]+$/g, '');
};

/** The same for text whose standard is not known: every code that looks like one is taken out. */
export const withoutAnyCode = (value, codes = []) => {
    const known = codes.reduce((current, code) => withoutCode(current, code), text(value));
    if (!CODE_PATTERNS.some((pattern) => pattern.test(known))) return known;
    return CODE_PATTERNS
        .reduce((current, pattern) => current.replace(new RegExp(pattern.source, `${pattern.flags}g`), ' '), known)
        .replace(/\(\s*[.:-]*\s*\)|\[\s*[.:-]*\s*\]/g, ' ')
        .replace(/[^\S\n]+/g, ' ')
        .replace(/^[\s:;,.·|–—-]+|[\s:;,·|–—-]+$/g, '');
};

const isStock = (question, options) => {
    const stem = text(question.questionText);
    return [stem, text(question.instruction)].some((value) => STOCK_STEMS.some((pattern) => pattern.test(value)))
        || [...options, text(question.correctAnswer)].some((value) => (
            STOCK_ANSWERS.some((pattern) => pattern.test(sentence(value)))
        ))
        || (STOCK_TRUE_STEM.test(stem) && STOCK_TRUE_EXPLANATION.test(text(question.explanation)));
};

/** Why a question may not be used, or an empty string when it is fine. */
export const findQuestionProblem = (question, { standardCode = '' } = {}) => {
    const options = optionTexts(question);
    if (isStock(question || {}, options)) return QUESTION_PROBLEMS.STOCK_WORDING;

    const studentText = [question?.instruction, question?.questionText, question?.explanation, ...options].map(text);
    if (studentText.some((value) => showsCode(value, standardCode))) return QUESTION_PROBLEMS.STANDARD_CODE;

    const asks = text(question?.questionText);
    if (!asks || (DIRECTIONS_ONLY.test(asks) && !text(question?.instruction))) return QUESTION_PROBLEMS.NO_QUESTION;
    return '';
};

const problemMessage = (index, problem) => `Question ${index + 1} cannot be used: ${PROBLEM_MESSAGES[problem]}.`;

/** Every unusable question of a list, with a message a teacher can act on. */
export const listQuestionProblems = (questions, context) => (Array.isArray(questions) ? questions : [])
    .flatMap((question, index) => {
        const problem = findQuestionProblem(question, context);
        return problem ? [{ index, problem, message: problemMessage(index, problem) }] : [];
    });

/** The first unusable question of a list. */
export const findFirstQuestionProblem = (questions, context) => listQuestionProblems(questions, context)[0] || null;

/**
 * Checks a saved list being edited. Questions already stored are left alone, so
 * an old question never blocks a teacher from correcting another one.
 */
export const findNewQuestionProblem = (questions, stored, context) => {
    const known = new Set((stored || []).map((question) => questionKey(question?.questionText)));
    const position = (questions || []).findIndex((question) => (
        !known.has(questionKey(question?.questionText)) && findQuestionProblem(question, context)
    ));
    if (position < 0) return null;
    const { problem } = findFirstQuestionProblem([questions[position]], context);
    return { index: position, problem, message: problemMessage(position, problem) };
};

/** The first of these questions that the other list already asks. */
export const findRepeatedQuestion = (questions, others) => {
    const taken = new Set((others || []).map((question) => questionKey(question?.questionText)));
    return (questions || []).find((question) => taken.has(questionKey(question?.questionText))) || null;
};

/**
 * Keeps the order but lets true/false answers take turns, so no run of them
 * can be answered with the same word. Extra ones with the same answer are left
 * out.
 */
export const balanceTrueFalse = (questions) => {
    const queues = { true: [], false: [] };
    for (const question of questions) {
        if (question.questionType === 'true_false') {
            queues[text(question.correctAnswer).toLowerCase() === 'true' ? 'true' : 'false'].push(question);
        }
    }
    let next = queues.true.length > queues.false.length ? 'true' : 'false';
    return questions.flatMap((question) => {
        if (question.questionType !== 'true_false') return [question];
        const picked = queues[next].shift();
        if (!picked) return [];
        next = next === 'true' ? 'false' : 'true';
        return [picked];
    });
};
