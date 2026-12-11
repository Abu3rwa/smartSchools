import DOMPurify from 'isomorphic-dompurify';

// R19: the editor and the server agree on exactly these tags. Keeping the list
// here means the preview cannot offer formatting the saved draft would lose.
export const DRAFT_CONTENT_TAGS = ['p', 'strong', 'em', 'ul', 'ol', 'li', 'h2', 'h3'];

const BLOCK_OPENERS = /<(?:div|section|article|blockquote|h1|h4|h5|h6)\b[^>]*>/gi;
const BLOCK_CLOSERS = /<\/(?:div|section|article|blockquote|h1|h4|h5|h6)>/gi;
const LISTS = ['UL', 'OL'];
const HEADINGS = ['H2', 'H3'];

// Browsers disagree on what contentEditable emits: Chrome writes <b>/<i> and
// <div> per line. Normalising first keeps the saved HTML identical across
// browsers and lets the same paragraph structure reach the email.
export const normalizeEditorHtml = (html) => String(html ?? '')
  .replace(/<br\s*\/?>/gi, '</p><p>')
  .replace(BLOCK_OPENERS, '<p>')
  .replace(BLOCK_CLOSERS, '</p>')
  .replace(/<b\b[^>]*>/gi, '<strong>')
  .replace(/<\/b>/gi, '</strong>')
  .replace(/<i\b[^>]*>/gi, '<em>')
  .replace(/<\/i>/gi, '</em>');

const escapeText = (value) => String(value)
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;');

const visibleLength = (html) => html.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim().length;

const inlineHtml = (node) => {
  if (node.nodeType === 3) return escapeText(node.nodeValue);
  if (node.nodeType !== 1) return '';
  const inner = Array.from(node.childNodes).map(inlineHtml).join('');
  if (node.tagName === 'STRONG') return visibleLength(inner) ? `<strong>${inner}</strong>` : '';
  if (node.tagName === 'EM') return visibleLength(inner) ? `<em>${inner}</em>` : '';
  // A block nested where only inline content belongs is flattened to its text.
  return inner;
};

/**
 * The exact HTML the editor may send to the server: the eight allowed tags,
 * no attributes, every inline run inside a paragraph, and no empty blocks.
 */
export const sanitizeDraftHtml = (html) => {
  const pre = normalizeEditorHtml(html);
  if (!pre.trim()) return '';

  const clean = DOMPurify.sanitize(pre, {
    ALLOWED_TAGS: DRAFT_CONTENT_TAGS,
    ALLOWED_ATTR: [],
    RETURN_DOM: true
  });

  const blocks = [];
  let inlineRun = [];
  const flushInline = () => {
    if (!inlineRun.length) return;
    const inner = inlineRun.join('');
    if (visibleLength(inner)) blocks.push(`<p>${inner}</p>`);
    inlineRun = [];
  };

  for (const node of Array.from(clean.childNodes)) {
    const tag = node.nodeType === 1 ? node.tagName : null;
    if (node.nodeType === 3) {
      if (node.nodeValue.trim()) inlineRun.push(escapeText(node.nodeValue));
      continue;
    }
    if (tag === 'P') {
      flushInline();
      const inner = Array.from(node.childNodes).map(inlineHtml).join('');
      if (visibleLength(inner)) blocks.push(`<p>${inner}</p>`);
      continue;
    }
    if (LISTS.includes(tag)) {
      flushInline();
      const items = Array.from(node.children)
        .filter((child) => child.tagName === 'LI')
        .map((child) => Array.from(child.childNodes).map(inlineHtml).join(''))
        .filter((inner) => visibleLength(inner))
        .map((inner) => `<li>${inner}</li>`);
      if (items.length) blocks.push(`<${tag.toLowerCase()}>${items.join('')}</${tag.toLowerCase()}>`);
      continue;
    }
    if (HEADINGS.includes(tag)) {
      flushInline();
      const inner = Array.from(node.childNodes).map(inlineHtml).join('');
      if (visibleLength(inner)) blocks.push(`<${tag.toLowerCase()}>${inner}</${tag.toLowerCase()}>`);
      continue;
    }
    inlineRun.push(inlineHtml(node));
  }
  flushInline();

  return blocks.join('');
};

export const isDraftHtmlEmpty = (html) => sanitizeDraftHtml(html) === '';
