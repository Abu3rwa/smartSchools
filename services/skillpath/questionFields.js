// A SkillPath question as a teacher writes it (the CSV columns, and the edit
// form) on one side, and as the practice player needs it on the other. There
// is one way across, so a question that passes the check page always plays.
import { createHash } from 'node:crypto';
import { resolvePracticeQuestionType } from '../../constants/practiceQuestionTypes.js';
import { findQuestionProblem, QUESTION_PROBLEMS, showsCode } from '../../utils/questionQuality.js';
import { validateGameItem, ITEM_LIMITS, ITEM_TYPES } from '../languageGameItems.js';
import { normalizeGameAnswer } from '../languageGameScoring.js';
import { parseNumericValue } from '../assessment/numericAnswer.js';
import { definitionToColumns } from '../assessment/answerFormat.js';

export const FIELD_LIMITS = Object.freeze({ passage: 6000, hint: 500, explanation: ITEM_LIMITS.explanation });
const BLANK = '___';
// The rules need a skill on every item; standard-tagged questions have none.
const NO_SKILL = '0'.repeat(24);

const text = (value) => String(value ?? '').trim();
const split = (value, separator) => text(value).split(separator).map((part) => part.trim()).filter(Boolean);
const TRUE_WORDS = new Set(['true', 't', 'صح', 'صحيح']);
const FALSE_WORDS = new Set(['false', 'f', 'خطأ', 'خطا']);

const trueFalseWord = (value) => {
    const word = text(value).toLowerCase();
    if (TRUE_WORDS.has(word)) return 'true';
    if (FALSE_WORDS.has(word)) return 'false';
    return '';
};
const isNumber = (value) => text(value) !== '' && Boolean(parseNumericValue(text(value), { allowFractions: true }));

// "{{b1}}" and long lines of underscores are the same one blank.
const withBlank = (prompt) => text(prompt).replace(/\{\{\s*(?:blank:)?\s*[A-Za-z0-9_-]+\s*\}\}/g, BLANK).replace(/_{2,}/g, BLANK);
const hasBlank = (prompt) => withBlank(prompt).includes(BLANK);

const isTrueFalseList = (options) => options.length === 2
    && new Set(options.map(trueFalseWord)).size === 2 && options.every(trueFalseWord);

const optionIndex = (options, wanted) => {
    const key = normalizeGameAnswer(wanted);
    if (!key) return -1;
    const byText = options.findIndex((option) => normalizeGameAnswer(option) === key);
    if (byText !== -1) return byText;
    const letter = key.match(/^(?:option[\s_-]*)?([a-f])[).:]?$/);
    const number = key.match(/^(?:option[\s_-]*)?([1-6])[).:]?$/);
    const index = letter ? letter[1].charCodeAt(0) - 97 : number ? Number(number[1]) - 1 : -1;
    return index >= 0 && index < options.length ? index : -1;
};

/** Works out the kind of question when the teacher left it blank. */
export const questionTypeOf = (fields) => {
    const written = resolvePracticeQuestionType(fields?.type);
    const options = (fields?.options || []).map(text).filter(Boolean);
    const answer = text(fields?.answer);
    if (written && written !== 'short_answer') {
        // "a|b" can only mean two right options.
        if (written === 'multiple_choice' && optionIndex(options, answer) === -1 && split(answer, '|').length > 1) return 'multiple_select';
        if (written === 'multiple_choice' && options.length === 0 && trueFalseWord(answer)) return 'true_false';
        return written;
    }
    if (options.length > 0) {
        if (isTrueFalseList(options)) return 'true_false';
        return optionIndex(options, answer) === -1 && split(answer, '|').length > 1 ? 'multiple_select' : 'multiple_choice';
    }
    if (written === 'short_answer') {
        // A word or two can be typed and marked; a written answer cannot.
        const short = split(answer, /[~|]/);
        return short.length > 0 && short.every((entry) => entry.split(/\s+/).length <= 4 && entry.length <= 40)
            ? 'fill_in_blank' : 'short_answer';
    }
    if (!answer) return '';
    if (/^(?:exact|tol|tolerance|range|rel|relative)::/i.test(answer)) return 'numeric_response';
    if (answer.includes('::')) return 'matching';
    if (split(answer, '>').length >= 3) return 'ordering';
    if (hasBlank(fields?.prompt)) return 'fill_in_blank';
    if (trueFalseWord(answer)) return 'true_false';
    if (split(answer, '~').every(isNumber) && split(answer, '~').length <= 2) return 'numeric_response';
    return 'fill_in_blank';
};

const numericColumn = (answer) => {
    if (answer.includes('::')) return answer;
    const parts = split(answer, '~');
    return parts.length === 2 && parts.every(isNumber) ? `range::${parts[0]}~${parts[1]}` : answer;
};

const problem = (kind, code) => ({ kind, code });

/**
 * The playable question, or why it cannot be used yet. Every problem has a
 * short code the page turns into plain words.
 */
export const buildQuestion = (fields, { externalId = 'question', standardCode = '' } = {}) => {
    const type = questionTypeOf(fields);
    const options = (fields?.options || []).map(text).filter(Boolean);
    const answer = text(fields?.answer);
    const passage = text(fields?.passage);
    const hint = text(fields?.hint);
    const explanation = text(fields?.explanation);
    let prompt = text(fields?.prompt);

    if (!prompt) return { item: null, type, problems: [problem('question', 'no_text')] };
    if (type && !ITEM_TYPES.includes(type)) return { item: null, type, problems: [problem('question', 'cannot_mark')] };
    if (passage.length > FIELD_LIMITS.passage || hint.length > FIELD_LIMITS.hint) {
        return { item: null, type, problems: [problem('question', 'too_long')] };
    }
    if (!answer) return { item: null, type, problems: [problem('answer', 'no_answer')] };

    const raw = { externalId, type, prompt, explanation, skillId: NO_SKILL, difficulty: 2 };
    if (type === 'multiple_choice' || type === 'multiple_select') {
        raw.options = options.map((option, index) => ({ id: String(index + 1), text: option }));
        if (type === 'multiple_choice') {
            const index = optionIndex(options, answer);
            if (index === -1) return { item: null, type, problems: [problem('answer', 'not_an_option')] };
            raw.correctOptionId = String(index + 1);
        } else {
            const picked = split(answer, '|').map((part) => optionIndex(options, part));
            if (picked.includes(-1) || new Set(picked).size < 2) return { item: null, type, problems: [problem('answer', 'not_an_option')] };
            raw.correctAnswer = [...new Set(picked)].sort((a, b) => a - b).map((index) => String(index + 1)).join('|');
        }
    } else if (type === 'true_false') {
        const list = isTrueFalseList(options) ? options : ['true', 'false'];
        raw.correctAnswer = trueFalseWord(answer) || trueFalseWord(list[optionIndex(list, answer)]);
        if (!raw.correctAnswer) return { item: null, type, problems: [problem('answer', 'not_true_false')] };
    } else if (type === 'matching') {
        raw.matchingPairs = answer;
    } else if (type === 'ordering') {
        raw.orderingItems = answer;
    } else if (type === 'numeric_response') {
        raw.numericRule = numericColumn(answer);
    } else if (type === 'fill_in_blank') {
        prompt = withBlank(prompt);
        if (!prompt.includes(BLANK)) prompt = `${prompt} ${BLANK}`;
        if (prompt.split(BLANK).length > 2) return { item: null, type, problems: [problem('question', 'one_blank')] };
        raw.prompt = prompt;
        raw.acceptedAnswers = split(answer, /[~|]/);
    }

    const { item, errors } = validateGameItem(raw);
    if (!item) {
        const messages = errors.map((entry) => entry.message).join(' ');
        if (/limit is|too long|at most/i.test(messages)) return { item: null, type, problems: [problem('question', 'too_long')] };
        if (errors.some((entry) => entry.field === 'options')) return { item: null, type, problems: [problem('question', 'options')] };
        const code = { matching: 'pairs', ordering: 'order', numeric_response: 'number' }[type];
        return { item: null, type, problems: [problem(code ? 'answer' : 'question', code || 'other')] };
    }

    const quality = findQuestionProblem({
        questionText: prompt, instruction: passage, explanation, questionType: type,
        options: item.options, correctAnswer: item.correctAnswer
    }, { standardCode });
    if (quality) {
        const code = quality === QUESTION_PROBLEMS.STANDARD_CODE ? 'shows_code'
            : quality === QUESTION_PROBLEMS.NO_QUESTION ? 'asks_nothing' : 'stock_wording';
        return { item: null, type, problems: [problem('question', code)] };
    }
    if (hint && showsCode(hint, standardCode)) return { item: null, type, problems: [problem('question', 'shows_code')] };

    delete item.skillId;
    if (passage) item.passage = passage;
    if (hint) item.hint = hint;
    return { item, type, problems: [] };
};

/* ------------------------------------------------------------------ */
/* Is it the same question?                                            */
/* ------------------------------------------------------------------ */

// Only letters and digits, so a full stop, a capital or a different blank
// never makes an old question look new.
export const cleanQuestionText = (value) => normalizeGameAnswer(
    String(value ?? '').replace(/\{\{[^}]*\}\}/g, ' ').replace(/_{2,}/g, ' ')
).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

const answerTextOf = (item) => {
    const type = resolvePracticeQuestionType(item.type);
    if (type === 'multiple_choice') return (item.options || []).find((option) => String(option.id) === String(item.correctOptionId))?.text || '';
    if (type === 'multiple_select') {
        const keys = new Set(split(item.correctAnswer, '|').map((key) => key.toUpperCase()));
        return (item.options || []).filter((option) => keys.has(String(option.id).toUpperCase())).map((option) => option.text).sort().join('|');
    }
    if (type === 'fill_in_blank') return item.acceptedAnswers?.[0] || '';
    if (type === 'matching') return (item.matchingPairs || []).map((pair) => `${pair.left}=${pair.right}`).sort().join('|');
    if (type === 'ordering') return (item.orderingItems || []).map((entry) => entry.text).join('>');
    return item.correctAnswer || '';
};

// "Choose the correct sentence." is asked many times with different answers,
// so the right answer is part of what makes a question the same one.
export const questionKeyOf = (item) => createHash('sha1')
    .update(`${cleanQuestionText(item?.prompt)}\u0000${cleanQuestionText(answerTextOf(item || {}))}`)
    .digest('hex')
    .slice(0, 24);

/** A stored question written back as the fields a teacher edits. */
export const fieldsFromItem = (item) => {
    const type = resolvePracticeQuestionType(item.type);
    const options = (item.options || []).map((option) => text(option.text));
    let answer = '';
    if (type === 'multiple_choice') answer = answerTextOf(item);
    else if (type === 'multiple_select') {
        const keys = new Set(split(item.correctAnswer, '|').map((key) => key.toUpperCase()));
        const picked = (item.options || []).map((option, index) => ({ option, index })).filter(({ option }) => keys.has(String(option.id).toUpperCase()));
        // An option that holds the separator itself is named by its letter.
        answer = picked.map(({ option, index }) => (String(option.text).includes('|') ? String.fromCharCode(65 + index) : text(option.text))).join('|');
    } else if (type === 'fill_in_blank') answer = (item.acceptedAnswers || []).join('~');
    else if (type === 'matching') answer = (item.matchingPairs || []).map((pair) => `${pair.left}::${pair.right}`).join('|');
    else if (type === 'ordering') answer = (item.orderingItems || []).map((entry) => entry.text).join(' > ');
    else if (type === 'numeric_response') {
        const column = definitionToColumns({ numericRule: item.numericRule }).numeric_rule || item.correctAnswer || '';
        answer = column.replace(/^(?:range|exact)::(?=[^|]*$)/, '');
    } else answer = item.correctAnswer || '';
    return {
        type,
        prompt: text(item.prompt),
        options,
        answer,
        passage: text(item.passage),
        hint: text(item.hint),
        explanation: text(item.explanation)
    };
};
