import { referenceTokens } from '../fluency/fluencyText.js';
import { readingBlocksFor } from '../ReadingViewPage/readingPresentation.js';

const sameSpacing = (left, right) => (
  String(left || '').replace(/\s+/g, ' ').trim() === String(right || '').replace(/\s+/g, ' ').trim()
);

/**
 * The teacher's recordings for one page, or null when the page needs browser speech.
 * A recording covers a whole block. When a page holds only part of a block, its word
 * times say which seconds belong to this page.
 */
export const pageClips = ({ page, level, parts = [] }) => {
  if (!page?.length || !level || !parts.length) return null;
  const blocks = new Map(readingBlocksFor(level).map((block) => [block.key, block]));
  const ranges = [];
  page.forEach(({ paragraph, start, end }) => {
    const from = paragraph.blockStart + start;
    const to = paragraph.blockStart + end;
    const previous = ranges[ranges.length - 1];
    if (previous?.blockKey === paragraph.blockKey) previous.to = to;
    else ranges.push({ blockKey: paragraph.blockKey, from, to });
  });

  const clips = [];
  for (const { blockKey, from, to } of ranges) {
    const block = blocks.get(blockKey);
    const part = parts.find((item) => item.key === blockKey
      && sameSpacing(item.text, block?.text)
      && (item.level === null || item.level === undefined || Number(item.level) === Number(level.targetLevel)));
    if (!block || !part) return null;
    const whole = !block.text.slice(0, from).trim() && !block.text.slice(to).trim();
    if (whole) {
      clips.push(part);
      continue;
    }
    const tokens = referenceTokens(block.text);
    const times = part.wordTimes || [];
    const first = tokens.findIndex((token) => token.start >= from);
    const last = tokens.findLastIndex((token) => token.end <= to);
    if (times.length !== tokens.length || first < 0 || last < first) return null;
    clips.push({ ...part, from: times[first][0], to: times[last][1] });
  }
  return clips;
};
