import { splitLongQuestion } from '../../../../../components/student/question/readingParagraphs.js';
import { getMatchingColumns, readMatchingSelections } from '../../../../../utils/mapPracticeMatching.js';
import { describeBlankAnswer, getBlankIds, getOrderingItems, readBlankAnswers, readOrderingOrder } from '../../../../../utils/mapPracticeObjectiveAnswers.js';

const text = (value) => String(value ?? '').trim();

/**
 * Partial credit is authored behaviour for matching and blanks, so one answer is enough to submit.
 * An ordering answer is only gradeable once every item is placed, so the button waits for the full set.
 */
export const isAnswerReady = (question, value) => {
    if (!question) return false;
    switch (question.questionType) {
        case 'multiple_select':
            return Array.isArray(value) && value.length > 0;
        case 'matching':
            return readMatchingSelections(value).size > 0 && getMatchingColumns(question).terms.length > 0;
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

/** What is sent: a written answer without the spaces around it. */
export const answerToSend = (value) => (typeof value === 'string' ? value.trim() : value);

const CHOICE_TYPES = ['multiple_choice', 'true_false', 'multiple_select'];

const rightLabels = (question, key) => {
    const wanted = text(key).split('|').map((part) => part.trim().toUpperCase()).filter(Boolean);
    return question.options
        .filter((option) => wanted.includes(text(option.label).toUpperCase()) || wanted.includes(text(option.text).toUpperCase()))
        .map((option) => option.label);
};

const describe = (question, value) => {
    if (question.questionType === 'matching') {
        return [...readMatchingSelections(value).entries()].map((pair) => pair.join(' → ')).join('\n');
    }
    if (question.questionType === 'ordering') {
        const words = new Map(getOrderingItems(question).map((item) => [item.id, item.text]));
        return readOrderingOrder(value).map((id, index) => `${index + 1}. ${words.get(id) || ''}`).join('\n');
    }
    if (question.questionType === 'fill_in_blank') return describeBlankAnswer(question, value);
    return text(value);
};

/** The answered question in the shape of the "See question" window. */
export const lookBackOf = ({ question, value, answer, key }) => {
    const { passage, questionText } = splitLongQuestion(question);
    const look = { passage, prompt: questionText, answer };
    if (!CHOICE_TYPES.includes(question.questionType) || !question.options?.length) {
        return { ...look, mine: describe(question, value) };
    }
    const mine = Array.isArray(value) ? value : [value];
    const right = rightLabels(question, key);
    return {
        ...look,
        choices: question.options.map((option) => ({
            id: option.label, text: option.text, mine: mine.includes(option.label), right: right.includes(option.label)
        }))
    };
};
