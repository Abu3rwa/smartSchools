import { referenceTokens } from '../fluency/fluencyText.js';
import { findVocabularyMatches } from '../ReadingViewPage/vocabularyHighlight.js';

/** What a part's number shows. Current wins, because its panel is the one on screen. */
export const partState = (part, isCurrent) => {
  if (isCurrent) return 'current';
  if (!part.available) return 'gone';
  return part.progress?.goalMet ? 'finished' : 'open';
};

/**
 * The part's text cut into plain text, tappable words and the word being read.
 * `currentWord` counts words the way the recording's word times do.
 */
export const textPieces = (text, vocabulary = [], currentWord = -1) => {
  const source = String(text || '');
  const current = currentWord >= 0 ? referenceTokens(source)[currentWord] : null;
  const pieces = [];
  const plain = (from, to) => {
    if (to <= from) return;
    if (!current || current.start >= to || current.end <= from) {
      pieces.push({ start: from, text: source.slice(from, to) });
      return;
    }
    const start = Math.max(from, current.start);
    const end = Math.min(to, current.end);
    if (start > from) pieces.push({ start: from, text: source.slice(from, start) });
    pieces.push({ start, text: source.slice(start, end), current: true });
    if (end < to) pieces.push({ start: end, text: source.slice(end, to) });
  };
  let cursor = 0;
  findVocabularyMatches(source, vocabulary).forEach((match) => {
    plain(cursor, match.start);
    pieces.push({
      start: match.start,
      text: match.term,
      word: match.vocabulary,
      current: Boolean(current && match.start < current.end && match.end > current.start),
    });
    cursor = match.end;
  });
  plain(cursor, source.length);
  return pieces;
};

export const clockTime = (seconds) => (
  `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`
);
