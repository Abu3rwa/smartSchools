/**
 * The next-step phrase bank (D2). Every phrase is authored in English and
 * Arabic; nothing is machine-translated at runtime. A phrase only names
 * standard codes — never a student, a mark or a comparison.
 */

export const NEXT_STEP_KEYS = Object.freeze({
    KEEP_WORKING: 'keep_working',
    KEEP_STRONG: 'keep_strong',
    START_CHECK: 'start_check',
    NO_GOALS: 'no_goals'
});

const AUTHORED = {
    en: {
        keep_working: 'Short daily practice on {codes}, then a short check next week.',
        keep_strong: 'Longer tasks on {codes} to keep this strong.',
        start_check: 'A short check on {codes} so we know where to start.',
        no_goals: 'Talk with the teacher to choose a first goal.'
    },
    ar: {
        keep_working: 'تدريب قصير يومي على {codes}، ثم تقييم قصير الأسبوع القادم.',
        keep_strong: 'مهام أطول على {codes} للحفاظ على هذا المستوى.',
        start_check: 'تقييم قصير على {codes} لنعرف من أين نبدأ.',
        no_goals: 'نتحدث مع المعلم لاختيار هدف أول.'
    }
};

const toCodes = (codes = [], limit = 3) => (Array.isArray(codes) ? codes : [])
    .map((code) => String(code || '').trim())
    .filter(Boolean)
    .slice(0, limit)
    .join(', ');

const fill = (template, values) => template.replace(/\{(\w+)\}/g, (match, key) => (
    values[key] !== undefined ? String(values[key]) : match
));

export const phraseText = ({ lang = 'en', key, codes = [] } = {}) => {
    const table = AUTHORED[lang === 'ar' ? 'ar' : 'en'];
    const template = table[key] || table.no_goals;
    return fill(template, { codes: toCodes(codes) });
};

/**
 * Every phrase the teacher may pick for this student. Phrases that need a code
 * list are omitted when no code fits, so a pick never produces an empty slot.
 */
export const nextStepOptions = ({ lang = 'en', workingOnCodes = [], waitingCodes = [], strongCodes = [] } = {}) => {
    const options = [];
    if (workingOnCodes.length > 0) {
        options.push({ key: NEXT_STEP_KEYS.KEEP_WORKING, text: phraseText({ lang, key: NEXT_STEP_KEYS.KEEP_WORKING, codes: workingOnCodes }) });
    }
    const checkCodes = waitingCodes.length > 0 ? waitingCodes : strongCodes;
    if (checkCodes.length > 0) {
        options.push({ key: NEXT_STEP_KEYS.START_CHECK, text: phraseText({ lang, key: NEXT_STEP_KEYS.START_CHECK, codes: checkCodes }) });
    }
    if (workingOnCodes.length === 0 && strongCodes.length > 0) {
        options.push({ key: NEXT_STEP_KEYS.KEEP_STRONG, text: phraseText({ lang, key: NEXT_STEP_KEYS.KEEP_STRONG, codes: strongCodes }) });
    }
    if (options.length === 0) {
        options.push({ key: NEXT_STEP_KEYS.NO_GOALS, text: phraseText({ lang, key: NEXT_STEP_KEYS.NO_GOALS }) });
    }
    return options;
};
