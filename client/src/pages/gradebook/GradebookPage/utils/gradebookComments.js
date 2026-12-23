const NAMED_ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

const decodeEntities = (text) => text.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (match, code) => {
    if (code[0] !== '#') return NAMED_ENTITIES[code.toLowerCase()] ?? match;
    const point = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : Number(code.slice(1));
    return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : match;
});

// Only real tags: a "<" in "5 < 7" is part of the sentence. Inline tags such as
// <b> can sit inside a word, so only the others leave a space behind.
const removeTags = (text) => text
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(/<\/?(?:a|b|em|font|i|mark|s|small|span|strong|sub|sup|u)(?:\s[^>]*)?>/gi, '')
    .replace(/<\/?[a-z][^>]*>/gi, ' ');

/** One line of plain text, whatever was typed or pasted into the remark. */
export const cleanComment = (value) => removeTags(decodeEntities(removeTags(String(value ?? ''))))
    .replace(/[\u200b\u2060\ufeff]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

// Classwork behaviour remarks end each part with its points: "Kept on task (+2)".
const removeBehaviourPoints = (text) => text.replace(/\s*\([+-]\s*\d+(?:\.\d+)?\)(?=\s*(?:;|$))/g, '');

/** "14 Dec 2026" in English, "14 ديسمبر 2026" in Arabic. */
export const formatAssessmentDate = (value, language = 'en') => {
    const date = value ? new Date(value) : null;
    if (!date || Number.isNaN(date.getTime())) return '';
    const month = new Intl.DateTimeFormat(language.startsWith('ar') ? 'ar-EG' : 'en-US', { month: 'short' }).format(date);
    return `${date.getDate()} ${month} ${date.getFullYear()}`;
};

export const sortByDate = (assessments = []) =>
    [...assessments].sort((a, b) => new Date(a.date || 0) - new Date(b.date || 0));

/** The clipboard text: one line per commented assessment, oldest first, without marks. */
export const buildCommentsText = ({ assessments = [], language = 'en', untitledLabel = '' }) =>
    sortByDate(assessments)
        .map((assessment) => {
            const comment = removeBehaviourPoints(cleanComment(assessment.remarks));
            if (!comment) return null;
            const heading = [
                formatAssessmentDate(assessment.date, language),
                cleanComment(assessment.title) || untitledLabel
            ].filter(Boolean).join(' – ');
            return heading ? `${heading}: ${comment}` : comment;
        })
        .filter(Boolean)
        .join('\n');
