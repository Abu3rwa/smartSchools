import xss from "xss";

// R19: the teacher's editor offers exactly these formats. Anything else a paste
// brings along is removed as a tag; its text stays so no sentence is lost.
const DRAFT_CONTENT_WHITELIST = {
  p: [],
  strong: [],
  em: [],
  ul: [],
  ol: [],
  li: [],
  h2: [],
  h3: [],
};

// Block-level tags the editor cannot produce. Their boundaries become
// paragraph breaks so words from two pasted blocks never fuse once the tags
// are stripped ("Math 8/10English 7/10").
const PASTED_BLOCK_OPENERS = /<(?:div|section|article|blockquote|h1|h4|h5|h6)\b[^>]*>/gi;
const PASTED_BLOCK_CLOSERS = /<\/(?:div|section|article|blockquote|h1|h4|h5|h6)>/gi;

export const sanitizeDraftContent = (content) => {
  let html = String(content ?? "").trim();

  html = html.replace(/<br\s*\/?>/gi, "</p><p>");
  html = html.replace(PASTED_BLOCK_OPENERS, "<p>");
  html = html.replace(PASTED_BLOCK_CLOSERS, "</p>");

  html = xss(html, {
    whiteList: DRAFT_CONTENT_WHITELIST,
    stripIgnoreTag: true,
    stripIgnoreTagBody: ["script", "style"],
  });

  // Boundary conversion above can leave empty paragraphs behind.
  html = html.replace(/<p>\s*<\/p>/gi, "").trim();

  // A fragment that starts or ends in loose text (or with the stray half of a
  // converted boundary) becomes its own paragraph.
  if (html && !/^<(p|ul|ol|h2|h3)>/i.test(html)) html = `<p>${html}`;
  if (html && !/<\/(p|ul|ol|h2|h3)>$/i.test(html)) html = `${html}</p>`;

  return html;
};
