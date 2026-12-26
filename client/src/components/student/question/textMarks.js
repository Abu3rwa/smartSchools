// Questions written in Word, Google Docs or an AI tool can hold marks such as
// **bold** and <u>word</u>. The words must look bold or underlined, because a
// question may ask about "the underlined word". Everything else stays text.

const ENTITIES = { '&nbsp;': ' ', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&apos;': "'", '&amp;': '&' };
const MARKED = /\*\*(\S(?:[^*]*?\S)?)\*\*|<(b|strong|i|em|u)>([\s\S]*?)<\/\2>/gi;
const STYLE = { b: 'bold', strong: 'bold', i: 'italic', em: 'italic', u: 'underline' };

const decode = (value) => value.replace(/&(?:nbsp|lt|gt|quot|#39|apos|amp);/gi, (entity) => ENTITIES[entity.toLowerCase()]);

/** Turns the line and paragraph tags into real new lines. */
export const withLineBreaks = (value) => String(value ?? '')
  .replace(/<br\s*\/?>/gi, '\n')
  .replace(/<\/p>\s*<p>/gi, '\n\n')
  .replace(/<\/?p>/gi, '');

const split = (value, styles) => {
  const parts = [];
  let cursor = 0;
  for (const match of value.matchAll(MARKED)) {
    if (match.index > cursor) parts.push({ text: decode(value.slice(cursor, match.index)), ...styles });
    const style = match[2] ? STYLE[match[2].toLowerCase()] : 'bold';
    parts.push(...split(match[1] ?? match[3], { ...styles, [style]: true }));
    cursor = match.index + match[0].length;
  }
  if (cursor < value.length) parts.push({ text: decode(value.slice(cursor)), ...styles });
  return parts;
};

/** [{ text, bold, italic, underline }] in reading order. */
export const markedParts = (value) => split(withLineBreaks(value), {});

/** The same words without any marks, to be read aloud. */
export const plainText = (value) => markedParts(value).map((part) => part.text).join('');
