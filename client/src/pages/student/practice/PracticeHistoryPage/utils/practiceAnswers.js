import { answerState } from '../../../../../components/student/answers/answerText.js';

/** The answers in question order, and the groups of the page. The server sends the newest first. */
export const groupAnswers = (history) => {
    const answers = [...(Array.isArray(history) ? history : [])]
        .reverse()
        .sort((first, second) => (Number(first.attemptNumber) || 0) - (Number(second.attemptNumber) || 0))
        .map((item, index) => ({
            id: String(item._id || index),
            number: Number(item.attemptNumber) || index + 1,
            state: answerState(item),
            item
        }));
    const right = answers.filter(({ state }) => state === 'right');
    const waiting = answers.filter(({ state }) => state === 'waiting');
    const again = answers.filter(({ state }) => !['right', 'waiting'].includes(state));
    return {
        answers, again, right, waiting,
        // An answer without a mark is not counted as wrong.
        marked: again.length + right.length,
        allRight: right.length > 0 && right.length === answers.length
    };
};

/** The day of the last answer. */
export const doneAt = (history) => (Array.isArray(history) ? history : [])
    .map((item) => new Date(item.answeredAt || NaN).getTime())
    .filter(Number.isFinite)
    .reduce((latest, time) => Math.max(latest, time), 0) || null;
