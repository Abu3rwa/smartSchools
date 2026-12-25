import { describeAnswer, expectedTextFor, normalizeWireType } from './skillpathResponses.js';

const choicesOf = (item, t) => {
  const type = normalizeWireType(item.type);
  if (type === 'true_false') return [{ id: 'true', text: t('play.true') }, { id: 'false', text: t('play.false') }];
  return type === 'multiple_choice' ? item.options || [] : null;
};

/** The card about a finished question, and the question to look at again. */
export const feedbackFor = ({ run, item, result, answer, number, t }) => {
  const right = result.result === 'right';
  const choices = choicesOf(item, t);
  const expected = choices?.find((choice) => choice.id === result.expected)?.text || expectedTextFor(item, result.expected);
  const card = {
    kind: right ? 'right' : 'wrong',
    number,
    answer: right ? '' : expected,
    explanation: result.explanation || '',
    note: run.daily && !right ? t('play.backSoon') : ''
  };
  // Older work may keep its answers hidden, so there is nothing more to show.
  if (!run.showsAnswers) return { card, look: null };
  return {
    card,
    look: {
      passage: item.passage ? { text: item.passage } : null,
      prompt: item.prompt,
      answer: expected,
      ...(choices
        ? { choices: choices.map((choice) => ({ ...choice, mine: choice.id === answer, right: choice.id === result.expected || (right && choice.id === answer) })) }
        : { mine: describeAnswer(item, answer) })
    }
  };
};
