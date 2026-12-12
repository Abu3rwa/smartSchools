/**
 * D6: optional AI polish for the class summary. Every standard code and every
 * number is swapped for a placeholder before the text leaves the server, so
 * the model can reword sentences but can never change a count. The reply must
 * carry the same placeholders, in the same order, exactly once, with no extra
 * digits and no weak/failed wording; otherwise it is rejected. Values are
 * filled back in locally, so the saved sentences stay equal to the engine.
 */

import { assertCondition } from '../../curriculum/curriculumErrors.js';

const TOKEN_RE = /\{\{[cn]\d+\}\}/g;
const BLOCKED_WORDING = /\b(weak|weakest|failed|failing|poor|deficient)\b/i;
const BLOCKED_WORDING_AR = /ضعيف|ضعيفة|راسب|راسبة|فاشل|فاشلة/;

const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const reject = (message) => {
    assertCondition(false, 422, message, { code: 'NARRATIVE_POLISH_REJECTED' });
};

/**
 * Replaces each standard code and each number with an ordered, unique token.
 * Tokens are positional, so the template is the only thing a model sees.
 */
export const lockSentences = ({ texts = [], codes = [] } = {}) => {
    let template = (Array.isArray(texts) ? texts : []).join('\n');
    const tokens = [];
    const counters = { c: 0, n: 0 };

    const nextToken = (kind) => {
        counters[kind] += 1;
        return `{{${kind}${counters[kind]}}}`;
    };

    const lockedCodes = [...new Set(
        (Array.isArray(codes) ? codes : []).map((code) => String(code || '').trim()).filter(Boolean)
    )].sort((a, b) => b.length - a.length);

    if (lockedCodes.length > 0) {
        const pattern = new RegExp(`(${lockedCodes.map(escapeRegex).join('|')})|(\\d+)`, 'g');
        template = template.replace(pattern, (match) => {
            const kind = lockedCodes.includes(match) ? 'c' : 'n';
            const token = nextToken(kind);
            tokens.push({ token, value: match, kind });
            return token;
        });
    } else {
        template = template.replace(/(\d+)/g, (match) => {
            const token = nextToken('n');
            tokens.push({ token, value: match, kind: 'n' });
            return token;
        });
    }

    return { template, tokens };
};

export const tokenFingerprint = (tokens = []) => (Array.isArray(tokens) ? tokens : [])
    .map((entry) => `${entry.kind}:${entry.value}`)
    .join('|');

export const fillLocked = ({ tokens = [], template = '' } = {}) => {
    let text = String(template || '');
    for (const entry of Array.isArray(tokens) ? tokens : []) {
        text = text.split(entry.token).join(String(entry.value));
    }
    return text;
};

/**
 * The prompt names no student and carries no digit outside its placeholders.
 * Language is passed so the polish keeps the sheet's language.
 */
export const buildPolishPrompt = ({ lang = 'en', template = '' } = {}) => {
    if (lang === 'ar') {
        return [
            'أعد صياغة الجمل التالية بأسلوب أوضح وأقرب إلى لغة أولياء الأمور.',
            'أبقِ كل رمز مثل {{c1}} أو {{n1}} كما هو تمامًا، وبنفس الترتيب، دون إضافة أي أرقام.',
            'لا تذكر أسماء الطلاب. لا تصف أي طالب بأنه ضعيف أو راسب.',
            'أعد الجمل فقط دون شرح.',
            '',
            String(template || '')
        ].join('\n');
    }
    return [
        'Rewrite the sentences below in plainer, warmer language for a family update.',
        'Keep every placeholder such as {{c1}} or {{n1}} exactly as written, in the same order, and add no numbers.',
        'Do not name any student. Do not call any student weak or failed.',
        'Reply with the rewritten sentences only, no explanation.',
        '',
        String(template || '')
    ].join('\n');
};

const assertSameTokens = ({ tokens = [], polished = '' }) => {
    const expected = (Array.isArray(tokens) ? tokens : []).map((entry) => entry.token);
    const found = polished.match(TOKEN_RE) || [];
    const sameShape = found.length === expected.length && found.every((token, index) => token === expected[index]);
    if (!sameShape) reject('The polished summary changed or dropped a locked number');
};

/**
 * Validates the model's wording against the locked placeholders, then fills
 * the real values back in. Throws 422 with NARRATIVE_POLISH_REJECTED on any
 * deviation, so the caller keeps the app's own sentences.
 */
export const applyPolished = ({ tokens = [], polished = '' } = {}) => {
    const source = String(polished || '').trim();
    if (!source) reject('The polished summary was empty');

    assertSameTokens({ tokens, polished: source });

    const withoutTokens = source.replace(TOKEN_RE, '');
    if (/\d/.test(withoutTokens)) reject('The polished summary contains a number it did not receive');
    if (BLOCKED_WORDING.test(source) || BLOCKED_WORDING_AR.test(source)) {
        reject('The polished summary uses wording families must not see');
    }

    return { text: fillLocked({ tokens, template: source }) };
};
