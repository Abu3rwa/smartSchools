import { findVocabularyMatches } from '../ReadingViewPage/vocabularyHighlight.js';
import { readingBlocksFor } from '../ReadingViewPage/readingPresentation.js';

/**
 * The paragraphs of one reading level, numbered through the whole story. A section can
 * hold several paragraphs, so each one remembers where it sits in its recorded block.
 */
export const storyParagraphs = (level) => {
  if (!level) return [];
  const paragraphs = [];
  readingBlocksFor(level).forEach((block) => {
    let first = true;
    for (const match of block.text.matchAll(/(?:(?!\n\s*\n)[\s\S])+/g)) {
      const text = match[0].trim();
      if (!text) continue;
      const number = paragraphs.length + 1;
      paragraphs.push({
        key: `${level.targetLevel ?? ''}-${number}`,
        number,
        blockKey: block.key,
        blockStart: match.index + match[0].indexOf(text),
        title: first ? block.title : '',
        text,
      });
      first = false;
    }
  });
  return paragraphs;
};

/** Adds the tappable words, and keeps a word pair such as "stamp law" on one page. */
export const withVocabulary = (paragraphs, vocabulary) => paragraphs.map((paragraph) => {
  const matches = findVocabularyMatches(paragraph.text, vocabulary);
  return { ...paragraph, matches, keep: matches.map(({ start, end }) => [start, end]) };
});

/** A slice of a paragraph as plain text and tappable words, in reading order. */
export const sliceSegments = ({ paragraph, start, end }) => {
  const segments = [];
  let cursor = start;
  (paragraph.matches || []).forEach((match) => {
    if (match.start < start || match.end > end) return;
    if (match.start > cursor) segments.push({ start: cursor, text: paragraph.text.slice(cursor, match.start) });
    segments.push({ start: match.start, text: match.term, word: match.vocabulary });
    cursor = match.end;
  });
  if (cursor < end) segments.push({ start: cursor, text: paragraph.text.slice(cursor, end) });
  return segments;
};

/** Each tappable word on a page once, in reading order. */
export const wordsOnPage = (page = []) => {
  const words = new Map();
  page.forEach((slice) => sliceSegments(slice).forEach(({ word }) => {
    if (word && !words.has(word.original)) words.set(word.original, word);
  }));
  return [...words.values()];
};

export const pageText = (page = []) => page
  .map(({ paragraph, start, end }) => paragraph.text.slice(start, end))
  .join(' ');

/** Where a page begins. It survives a new text size, a new window and a new level. */
export const placeOfPage = (page) => ({
  number: page?.[0]?.paragraph.number || 1,
  offset: page?.[0]?.start || 0,
});

/** The page that holds a place in the story. */
export const pageIndexOf = (pages, place) => {
  if (!place) return 0;
  let found = 0;
  pages.forEach((page, index) => {
    const { number, offset } = placeOfPage(page);
    if (number < place.number || (number === place.number && offset <= place.offset)) found = index;
  });
  return found;
};

/** Another level can have fewer or more paragraphs, so keep the same part of the story. */
export const placeInLevel = (place, fromCount, toCount) => {
  if (!place || !fromCount || !toCount) return null;
  if (fromCount === toCount) return { number: place.number, offset: 0 };
  const number = Math.round(((place.number - 1) / fromCount) * toCount) + 1;
  return { number: Math.min(toCount, Math.max(1, number)), offset: 0 };
};

/** The saved page, moved to match when this screen makes a different number of pages. */
export const restoredPageIndex = (saved, pageCount) => {
  if (!saved || !pageCount) return 0;
  const page = saved.total && saved.total !== pageCount
    ? Math.round((saved.page / saved.total) * pageCount)
    : saved.page;
  return Math.min(pageCount, Math.max(1, page)) - 1;
};

/** Reading levels to choose from. One version means no choice, and no grade on screen. */
export const levelChoices = (levels = [], recommendedIndex = -1) => (levels.length < 2 ? [] : levels.map((level, index) => ({
  index,
  grade: level.targetLevel,
  forYou: index === recommendedIndex,
})));
