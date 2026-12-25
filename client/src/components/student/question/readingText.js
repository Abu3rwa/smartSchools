const NUMBERED = /^\s*[([]?\d+[)\].:]/;

/** The paragraphs of a text. An empty line starts a new one; without any, every line does. */
export const paragraphsOf = (value) => {
  const text = String(value ?? '').replace(/\r\n?/g, '\n').trim();
  if (!text) return [];
  return text.split(/\n\s*\n/.test(text) ? /\n\s*\n+/ : /\n+/).map((part) => part.trim()).filter(Boolean);
};

/** False when the teacher's text has its own numbers already. */
export const needsNumbers = (paragraphs) => !paragraphs.some((part) => NUMBERED.test(part));
