import { questionWords, rightWords, studentWords } from '../../../../../components/student/answers/answerText.js';
import { splitLongQuestion } from '../../../../../components/student/question/readingParagraphs.js';
import { isMatchingComplete, readMatchingSelections } from '../../../../../utils/mapPracticeMatching.js';
import { describeStudentAnswer, getBlankIds, getOrderingItems, readBlankAnswers, readOrderingOrder, splitStemByBlanks } from '../../../../../utils/mapPracticeObjectiveAnswers.js';

const text = (value) => String(value ?? '').trim();

/**
 * Partial credit is authored behaviour for blanks, so one answer is enough to submit.
 * A matching answer is sent once every row has its match, and an ordering answer once every item is placed.
 */
export const isAnswerReady = (question, value) => {
    if (!question) return false;
    switch (question.questionType) {
        case 'multiple_select':
            return Array.isArray(value) && value.length > 0;
        case 'matching':
            return isMatchingComplete(question, value);
        case 'ordering': {
            const items = getOrderingItems(question).length;
            return items > 0 && readOrderingOrder(value).length === items;
        }
        case 'fill_in_blank':
            return [...readBlankAnswers(value).values()].some(Boolean) && getBlankIds(question).length > 0;
        default:
            return text(value) !== '';
    }
};

/** When the time is up, the rows a student did match still count, so they are sent as they are. */
export const canSendAtTimeUp = (question, value) => (question?.questionType === 'matching'
    ? readMatchingSelections(value).size > 0
    : isAnswerReady(question, value));

/** What is sent: a written answer without the spaces around it. */
export const answerToSend = (value) => (typeof value === 'string' ? value.trim() : value);

const CHOICE_TYPES = ['multiple_choice', 'true_false', 'multiple_select'];

const rightLabels = (question, key) => {
    const wanted = text(key).split('|').map((part) => part.trim().toUpperCase()).filter(Boolean);
    return question.options
        .filter((option) => wanted.includes(text(option.label).toUpperCase()) || wanted.includes(text(option.text).toUpperCase()))
        .map((option) => option.label);
};

const describe = (question, value) => (question.questionType === 'matching'
    ? [...readMatchingSelections(value).entries()].map((pair) => pair.join(' = ')).join('; ')
    : describeStudentAnswer(question, value));

/** The sentence with each answer in its own blank. */
const sentenceOf = (question, parts) => {
    const byName = new Map(parts.map((part) => [part.name, part]));
    const pieces = splitStemByBlanks(question.questionText, getBlankIds(question));
    if (!pieces.every((piece) => piece.type === 'text' || byName.has(piece.id))) return null;
    return pieces.map((piece) => (piece.type === 'text' ? { text: piece.text } : { part: byName.get(piece.id) }));
};

/**
 * The answered question in the shape of the "See question" window: its choices,
 * its sentence, its rows, or else the two answers in words. `parts` are the
 * marks of the server; an answer that came without them has no marks to show.
 */
export const lookBackOf = ({ question, value, answer, key, kind, parts = [] }) => {
    const { passage, questionText } = splitLongQuestion(question);
    const { questionType } = question;
    if (CHOICE_TYPES.includes(questionType) && question.options?.length) {
        const mine = Array.isArray(value) ? value : [value];
        const right = rightLabels(question, key);
        return {
            passage,
            prompt: questionText,
            choices: question.options.map((option) => ({
                id: option.label, text: option.text, mine: mine.includes(option.label), right: right.includes(option.label)
            }))
        };
    }
    if (parts.length) {
        const score = { right: parts.filter((part) => part.right).length, total: parts.length };
        const sentence = questionType === 'fill_in_blank' ? sentenceOf(question, parts) : null;
        if (sentence) return { passage, sentence, score };
        if (questionType === 'matching' || questionType === 'ordering') return { passage, prompt: questionText, rows: parts, score };
    }
    const item = { ...question, isCorrect: kind === 'right', studentAnswer: describe(question, value), correctAnswer: key, correctAnswerDisplay: answer };
    return { passage, prompt: questionWords({ ...item, questionText }), mine: studentWords(item), right: kind === 'right' ? null : rightWords(item) };
};
