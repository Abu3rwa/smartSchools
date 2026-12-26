import { expectedTextFor, normalizeWireType } from './skillpathResponses.js';

// A longer answer goes on its own line, under the title.
const TITLE_ANSWER = 40;

const choicesOf = (item, t) => {
  const type = normalizeWireType(item.type);
  if (type === 'true_false') return [{ id: 'true', text: t('play.true') }, { id: 'false', text: t('play.false') }];
  return ['multiple_choice', 'multiple_select'].includes(type) ? item.options || [] : null;
};

/** What the bar under the answers says after a check. */
export const feedbackFor = ({ item, result, tryNumber = 1, t }) => {
  if (result.result === 'again') {
    return { tone: 'wrong', title: t('play.notRightAgain'), answer: '', text: result.hint || t('play.tryAgainHelp') };
  }
  const text = result.explanation || '';
  if (result.result === 'right') {
    return { tone: 'right', title: t(tryNumber > 1 ? 'play.rightNow' : 'play.rightFirst'), answer: '', text };
  }
  const expected = choicesOf(item, t)?.find((choice) => choice.id === result.expected)?.text || expectedTextFor(item, result.expected);
  // Older work may keep its answers hidden.
  if (!expected) return { tone: 'wrong', title: t('play.notRight'), answer: '', text };
  const short = expected.length <= TITLE_ANSWER && !expected.includes('\n');
  return {
    tone: 'wrong',
    title: short ? t('play.answerIs', { answer: expected }) : t('play.answerTitle'),
    answer: short ? '' : expected,
    text
  };
};

/**
 * Which choices are already known to be right or wrong. While a second try is
 * open only the student's own mistake is shown, never the answer.
 */
export const marksFor = ({ item, answer, missed = [], result }) => {
  const type = normalizeWireType(item.type);
  const marks = Object.fromEntries(missed.map((id) => [id, 'wrong']));
  if (!result || result.result === 'again') return marks;
  const right = result.result === 'right';
  if (type === 'multiple_select') {
    const expected = String(result.expected || '').split('; ');
    const isRight = (option) => (right ? answer.includes(option.id) : expected.includes(option.text));
    (item.options || []).forEach((option) => {
      if (isRight(option)) marks[option.id] = 'right';
      else if (answer.includes(option.id) && result.expected) marks[option.id] = 'wrong';
    });
    return marks;
  }
  if (!right && answer) marks[answer] = 'wrong';
  const rightId = right ? answer : result.expected;
  if (rightId) marks[rightId] = 'right';
  return marks;
};
