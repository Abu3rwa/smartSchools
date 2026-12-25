// Finds the school standard a question belongs to. A code that is written in
// the file must match exactly. Anything else is only ever a suggestion the
// teacher accepts with one tap.
import Standard from '../../models/Standard.js';

// Not skills a student can practise on their own.
const GENERAL_CATEGORIES = new Set(['general_assessment', 'grammar_assessment']);
const STOP_WORDS = new Set(('a an and are as at be by for from has have in is it its of on or that the their this to was were which '
    + 'with what who whom how when where why do does did use uses using used student students grade level appropriate including include '
    + 'word words sentence sentences question answer correct choose write read best following each').split(' '));

export const listStandards = async ({ schoolId, subjectId, grade, StandardModel = Standard }) => {
    const rows = await StandardModel.find({ school: schoolId, subject: subjectId, gradeLevel: Number(grade), isActive: { $ne: false } })
        .select('code name description category')
        .sort({ code: 1 })
        .lean();
    return rows.filter((row) => !GENERAL_CATEGORIES.has(String(row.category || '').toLowerCase()));
};

const stem = (word) => (word.length > 4 ? word.replace(/(?:ies|ing|ed|es|s)$/, '') : word);
const tokens = (value) => (String(value ?? '').toLowerCase().normalize('NFKC').match(/[\p{L}]{3,}/gu) || [])
    .filter((word) => !STOP_WORDS.has(word))
    .map(stem);
const codeKey = (value) => String(value ?? '').toUpperCase().replace(/\s+/g, '');
const codeParts = (value) => codeKey(value).split(/[^A-Z0-9]+/).filter(Boolean).sort().join('.');

export const createStandardMatcher = (standards = []) => {
    const byCode = new Map(standards.map((standard) => [codeKey(standard.code), standard]));
    const byName = new Map(standards.map((standard) => [String(standard.name || '').trim().toLowerCase(), standard]));
    const profiles = standards.map((standard) => ({
        standard,
        words: new Set(tokens(`${standard.name || ''} ${standard.description || ''}`))
    }));
    const seenIn = new Map();
    profiles.forEach(({ words }) => words.forEach((word) => seenIn.set(word, (seenIn.get(word) || 0) + 1)));

    return {
        find: (written) => {
            const code = codeKey(written);
            if (!code) return null;
            return byCode.get(code) || byName.get(String(written).trim().toLowerCase()) || null;
        },
        suggest: (row) => {
            // "L.5.1" and "ELA.5.L.1" are the same standard written two ways.
            const parts = codeParts(row.standardText);
            if (parts) {
                const near = standards.filter((standard) => {
                    const own = codeParts(standard.code).split('.');
                    const wanted = parts.split('.');
                    return wanted.length >= 2 && wanted.every((part) => own.includes(part)) && own.length - wanted.length <= 1;
                });
                if (near.length === 1) return near[0];
            }
            const words = new Set(tokens([row.prompt, row.hint, row.explanation, row.standardText, ...(row.options || [])].join(' ')));
            let best = null;
            let bestScore = 0;
            for (const { standard, words: own } of profiles) {
                let score = 0;
                own.forEach((word) => {
                    if (words.has(word)) score += Math.log(1 + standards.length / seenIn.get(word));
                });
                if (score > bestScore) { best = standard; bestScore = score; }
            }
            return best;
        }
    };
};
