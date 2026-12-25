import { withLineBreaks } from './markedText.js';

const NUMBERED = /^\s*[([]?\d+[)\].:]/;
const ENDS_LIKE_QUESTION = /[?؟:]["”'’)]*$/;
const TITLE_MAX = 90;
const PROSE_MIN = 75;
const LONG_QUESTION = 400;
const LEAD_IN = /^(?:please |now )?(?:read|look at|use|listen to|study)\b|^(?:اقرأ|اقرئي|انظر)/i;

const clean = (value) => withLineBreaks(value).replace(/\r\n?/g, '\n').trim();

/** The paragraphs of a text. An empty line starts a new one; without any, every line does. */
export const paragraphsOf = (value) => {
  const text = clean(value);
  if (!text) return [];
  return text.split(/\n\s*\n/.test(text) ? /\n\s*\n+/ : /\n+/).map((part) => part.trim()).filter(Boolean);
};

/** False when the teacher's text has its own numbers already. */
export const needsNumbers = (paragraphs) => !paragraphs.some((part) => NUMBERED.test(part));

/**
 * SkillPath keeps a title as the first line of the text. It must not be
 * counted as paragraph 1. A poem's first line is not a title: only a short
 * line without an ending, above a long line of prose, is.
 */
export const withTitle = (passage) => {
  if (passage.title) return passage;
  const [first, ...rest] = clean(passage.text).split('\n');
  const isTitle = first.length <= TITLE_MAX && !/[.!?؟,;:"”]$/.test(first.trim()) && !NUMBERED.test(first)
    && (rest.find((line) => line.trim()) || '').length >= PROSE_MIN;
  return isTitle ? { ...passage, title: first.trim(), text: rest.join('\n').trim() } : passage;
};

/**
 * Older quizzes keep a whole story inside the question. The story moves to the
 * text panel and the question itself stays above the answers.
 */
export const splitLongQuestion = (question) => {
  const { questionText, questionType, passage } = question || {};
  if (passage?.text || questionType === 'fill_in_blank' || String(questionText || '').length < LONG_QUESTION) return question;
  const text = clean(questionText);
  const separator = /\n\s*\n/.test(text) ? '\n\n' : '\n';
  const parts = paragraphsOf(text);
  if (parts.length < 2) return question;
  const asksFirst = ENDS_LIKE_QUESTION.test(parts[0]) && !ENDS_LIKE_QUESTION.test(parts[parts.length - 1]);
  const asked = asksFirst ? parts.shift() : parts.pop();
  if (asked.length >= LONG_QUESTION) return question;
  // "Read the story." is an instruction. Counted as paragraph 1, it would move every number.
  const hasLeadIn = parts.length > 1 && parts[0].length <= TITLE_MAX && LEAD_IN.test(parts[0]);
  const instruction = [question.instruction, hasLeadIn ? parts.shift() : ''].filter(Boolean).join(' ');
  return { ...question, instruction, questionText: asked, passage: { title: '', text: parts.join(separator) } };
};
