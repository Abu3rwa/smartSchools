import Standard from '../../../models/Standard.js';

export const normalizeStandardCode = (code = '') => String(code || '').trim().toUpperCase();

export const toStandardLink = (standard = {}) => ({
    standardId: standard._id || null,
    sourceType: 'school_defined',
    code: normalizeStandardCode(standard.code),
    title: standard.name || '',
    description: standard.description || '',
    framework: standard.framework || ''
});

export const findSchoolStandards = async ({ schoolId, codes = [] } = {}) => Standard.find({
    school: schoolId,
    code: { $in: codes },
    isActive: true
})
    .select('code name description framework subject gradeLevel')
    .lean();

const matchesScope = ({ standard, subjectId, gradeLevel }) => {
    const standardSubject = String(standard?.subject?._id || standard?.subject || '');
    return standardSubject === String(subjectId || '')
        && Number(standard?.gradeLevel) === Number(gradeLevel);
};

export const resolveStandardMatches = async ({
    schoolId,
    subjectId,
    gradeLevel,
    codes = [],
    findStandards = findSchoolStandards
}) => {
    const uniqueCodes = [...new Set(codes.map(normalizeStandardCode).filter(Boolean))];
    if (uniqueCodes.length === 0) return { matches: {}, unmatchedCodes: [] };

    const standards = await findStandards({ schoolId, codes: uniqueCodes });
    const scoped = new Map();
    const schoolWide = new Map();

    for (const standard of standards || []) {
        const code = normalizeStandardCode(standard?.code);
        if (!code) continue;
        if (matchesScope({ standard, subjectId, gradeLevel })) {
            scoped.set(code, standard);
        } else if (!schoolWide.has(code)) {
            schoolWide.set(code, standard);
        }
    }

    const matches = {};
    const unmatchedCodes = [];
    for (const code of uniqueCodes) {
        const standard = scoped.get(code) || schoolWide.get(code);
        if (standard) {
            matches[code] = toStandardLink(standard);
        } else {
            unmatchedCodes.push(code);
        }
    }

    return { matches, unmatchedCodes };
};
