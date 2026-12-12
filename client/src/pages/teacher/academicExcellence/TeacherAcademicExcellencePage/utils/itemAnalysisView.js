// Display helpers for the Responses panel. Everything here is read-only: it
// turns stored item-analysis fields into teacher-facing labels and never
// derives a new score.

const QUESTION_TYPE_KEYS = {
  multiple_choice: 'unitResults.itemAnalysis.types.multipleChoice',
  mcq: 'unitResults.itemAnalysis.types.multipleChoice',
  true_false: 'unitResults.itemAnalysis.types.trueFalse',
  tf: 'unitResults.itemAnalysis.types.trueFalse',
  short_answer: 'unitResults.itemAnalysis.types.shortAnswer',
  fill_in_blank: 'unitResults.itemAnalysis.types.fillInBlank',
  multi_select: 'unitResults.itemAnalysis.types.multiSelect',
  matching: 'unitResults.itemAnalysis.types.matching',
  ordering: 'unitResults.itemAnalysis.types.ordering',
  numeric: 'unitResults.itemAnalysis.types.numeric',
  text: 'unitResults.itemAnalysis.types.written'
};

export const questionTypeLabelKey = (questionType) => {
  const key = String(questionType || '').trim().toLowerCase();
  return QUESTION_TYPE_KEYS[key] || '';
};

const BLANK_TOKEN = /\{\{\s*([^{}]+?)\s*\}\}/g;

// "My brother {{b1}} (try)" becomes text + numbered blank segments. A blank's
// number is its first appearance in the template, so a reused id keeps the
// same box.
export const splitTemplate = (value) => {
  const text = String(value ?? '');
  const numbers = new Map();
  const segments = [];
  let lastIndex = 0;
  let match;

  BLANK_TOKEN.lastIndex = 0;
  while ((match = BLANK_TOKEN.exec(text)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ type: 'text', value: text.slice(lastIndex, match.index) });
    }
    const blankId = match[1];
    if (!numbers.has(blankId)) numbers.set(blankId, numbers.size + 1);
    segments.push({ type: 'blank', id: blankId, number: numbers.get(blankId) });
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < text.length) {
    segments.push({ type: 'text', value: text.slice(lastIndex) });
  }
  return segments;
};

const PAIR_SEPARATOR = /[|;]/;
// Blank ids are authored as b1/blank1; a bare number only counts when the
// answer uses the unambiguous "1::value" form.
const NAMED_PAIR_PATTERN = /^\s*([A-Za-z_][A-Za-z_]*\d+)\s*::?\s*([\s\S]*)$/;
const NUMERIC_PAIR_PATTERN = /^\s*(\d+)\s*::\s*([\s\S]*)$/;

// A fill-in-the-blank answer is stored as "b1::tried|b2::cheered" (older rows
// use "b1: tried; b2: cheered"). Returns null for any other answer shape.
export const blankAnswerParts = (value) => {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  if (!text) return null;

  if (text.startsWith('{') || text.startsWith('[')) {
    try {
      const parsed = JSON.parse(text);
      const entries = Array.isArray(parsed)
        ? parsed.map((entry) => [entry?.id, entry?.text ?? entry?.value])
        : Object.entries(parsed);
      const parts = entries
        .map(([id, answer]) => {
          const digits = String(id ?? '').match(/\d+/);
          if (!digits) return null;
          return { id: String(id), number: Number(digits[0]), value: String(answer ?? '').trim() };
        })
        .filter((part) => part && part.value);
      return parts.length > 0 ? parts : null;
    } catch {
      return null;
    }
  }

  const chunks = text.split(PAIR_SEPARATOR).map((chunk) => chunk.trim()).filter(Boolean);
  if (chunks.length === 0) return null;

  const parts = [];
  for (const chunk of chunks) {
    const match = chunk.match(NAMED_PAIR_PATTERN) || chunk.match(NUMERIC_PAIR_PATTERN);
    if (!match) return null;
    const digits = match[1].match(/\d+/);
    if (!digits) return null;
    parts.push({
      id: match[1],
      number: Number(digits[0]),
      value: match[2].trim()
    });
  }
  return parts;
};

const QUOTE_PAIRS = [['"', '"'], ['“', '”'], ['‘', '’'], ["'", "'"]];

// Answers are authored with their own quotes; the panel adds one pair, so any
// wrapping quotes (including doubled ones) are stripped first.
export const stripQuotes = (value) => {
  let text = String(value ?? '').trim();
  let changed = true;
  while (changed) {
    changed = false;
    for (const [open, close] of QUOTE_PAIRS) {
      if (text.length >= open.length + close.length && text.startsWith(open) && text.endsWith(close)) {
        text = text.slice(open.length, text.length - close.length).trim();
        changed = true;
      }
    }
  }
  return text;
};

export const quoteAnswer = (value) => `“${stripQuotes(value)}”`;

export const roundedPercent = (value) => {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(0, Math.min(100, Math.round(number))) : 0;
};

export const barSegments = (item = {}) => {
  const incorrect = roundedPercent(item.incorrectPercent);
  return { incorrect, correct: 100 - incorrect };
};

export const displayQuestion = (item = {}, t) => {
  const text = String(item?.questionText || '').trim();
  const typeKey = questionTypeLabelKey(item?.questionType);
  const number = Number.isFinite(Number(item?.questionNumber)) && Number(item?.questionNumber) > 0
    ? Number(item.questionNumber)
    : null;
  const meta = [
    number ? t('unitResults.itemAnalysis.questionNumber', { number }) : '',
    typeKey ? t(typeKey) : ''
  ].filter(Boolean).join(' · ');
  return {
    text,
    hasText: Boolean(text),
    meta,
    fallback: t('unitResults.itemAnalysis.questionFallback')
  };
};

// The option label (A, B, …) beside an answer when the question carries one;
// numeric-only ids from live slides are not labels.
export const optionLabel = (item = {}, option) => {
  const value = String(option ?? '');
  const match = (Array.isArray(item?.options) ? item.options : [])
    .find((entry) => String(entry?.text ?? '') === value || String(entry?.label ?? '') === value);
  const label = String(match?.label || '').trim();
  return /^[A-Za-z]{1,2}$/.test(label) ? label : '';
};

const questionNumber = (item) => {
  const raw = item?.questionNumber;
  if (raw === null || raw === undefined || raw === '') return null;
  const number = Number(raw);
  return Number.isFinite(number) ? number : null;
};

export const sortItems = (items, mode = 'incorrect') => {
  const rows = Array.isArray(items) ? [...items] : [];
  const byKey = (a, b) => String(a?.questionKey || '').localeCompare(String(b?.questionKey || ''));
  if (mode === 'order') {
    return rows.sort((a, b) => {
      const aNumber = questionNumber(a);
      const bNumber = questionNumber(b);
      if (aNumber !== null && bNumber !== null && aNumber !== bNumber) return aNumber - bNumber;
      if (aNumber !== null && bNumber === null) return -1;
      if (aNumber === null && bNumber !== null) return 1;
      return byKey(a, b);
    });
  }
  return rows.sort((a, b) => (
    (Number(b?.incorrectPercent) || 0) - (Number(a?.incorrectPercent) || 0)
    || (Number(b?.answers) || 0) - (Number(a?.answers) || 0)
    || byKey(a, b)
  ));
};

export const itemKey = (item, index = 0) => String(item?.questionKey || `item-${index}`);
