import { normalizeTeachingStatusSettings } from './teachingStatusSettings.js';

const DEFAULT_ACADEMIC_EXCELLENCE_RETEACH = Object.freeze({

    wholeClassPercent: 50,
    wholeClassMinAssessedPercent: 50,
    wholeClassMinStudents: 3,
    individualMaxStudents: 3
});

export const EVIDENCE_LIVE_LESSON_MODES = ['off', 'teaching_only', 'full'];

// A6: the support pack keeps the teacher's last sizes and session type, so the
// next pack opens pre-filled. These are the same defaults the pack service uses.
export const DEFAULT_SUPPORT_PACK_PREFERENCES = Object.freeze({
    practiceCount: 6,
    recheckCount: 4,
    sessionType: 'classwork'
});

export const SUPPORT_PACK_SESSION_TYPES = ['classwork', 'homework'];

const supportPackCount = (value, fallback) => {
    const number = Number(value);
    if (!Number.isFinite(number)) return fallback;
    return Math.min(20, Math.max(1, Math.round(number)));
};

// A preference, not a rule: unknown or missing fields fall back instead of
// failing the profile save. A non-object is not a preference at all.
export const normalizeSupportPackPreferences = (input) => {
    if (!isPlainObject(input)) return undefined;
    return {
        practiceCount: supportPackCount(input.practiceCount, DEFAULT_SUPPORT_PACK_PREFERENCES.practiceCount),
        recheckCount: supportPackCount(input.recheckCount, DEFAULT_SUPPORT_PACK_PREFERENCES.recheckCount),
        sessionType: SUPPORT_PACK_SESSION_TYPES.includes(input.sessionType)
            ? input.sessionType
            : DEFAULT_SUPPORT_PACK_PREFERENCES.sessionType
    };
};

// D1: every assessment type is Year level / Teaching status only / Not used.
export const EVIDENCE_TYPE_MODES = ['year_level', 'teaching_only', 'off'];

// Quiz and Test reach the year level by default; homework, classwork and
// projects feed the current teaching picture unless the school changes them.
export const DEFAULT_EVIDENCE_TYPE_MODE = Object.freeze({
    quiz: 'year_level',
    test: 'year_level',
    homework: 'teaching_only',
    classwork: 'teaching_only',
    project: 'teaching_only'
});

// Read a stored value leniently: the three modes pass through, and the legacy
// booleans map true → year level and false → teaching status only (D1), so old
// documents keep working without a migration. Anything else is null.
export const normalizeEvidenceTypeMode = (value) => {
    if (EVIDENCE_TYPE_MODES.includes(value)) return value;
    if (value === true || value === 'true') return 'year_level';
    if (value === false || value === 'false') return 'teaching_only';
    return null;
};

// Which assessments count as evidence (plan §5.2 / Q4, Q10, Q11). Live lesson
// answers count for teaching status only unless the school says otherwise, and
// plain gradebook marks never count unless switched on.
const DEFAULT_ACADEMIC_EXCELLENCE_EVIDENCE = Object.freeze({
    assignmentTypes: DEFAULT_EVIDENCE_TYPE_MODE,
    liveLessons: 'teaching_only',
    readingLessons: true,
    gradebookMarks: false
});

export const EVIDENCE_SETTINGS_ERROR = 'EVIDENCE_SETTINGS_INVALID';

const isPlainObject = (value) => (
    value !== null && typeof value === 'object' && !Array.isArray(value)
);

// Lenient on read: unknown keys are dropped and unknown values fall back to
// the defaults, so a stored settings document with old or malformed values
// can never break the settings page.
const normalizeEvidence = (input = {}) => {
    const source = isPlainObject(input) ? input : {};
    const types = isPlainObject(source.assignmentTypes) ? source.assignmentTypes : {};
    const assignmentTypes = {};
    for (const key of Object.keys(DEFAULT_EVIDENCE_TYPE_MODE)) {
        assignmentTypes[key] = normalizeEvidenceTypeMode(types[key])
            || DEFAULT_EVIDENCE_TYPE_MODE[key];
    }

    return {
        assignmentTypes,
        liveLessons: EVIDENCE_LIVE_LESSON_MODES.includes(source.liveLessons)
            ? source.liveLessons
            : DEFAULT_ACADEMIC_EXCELLENCE_EVIDENCE.liveLessons,
        readingLessons: source.readingLessons !== false,
        gradebookMarks: source.gradebookMarks === true
    };
};

// Strict on update: a supplied value that is not valid is rejected with a
// clear, action-able error instead of being silently replaced.
export const validateEvidenceSettings = (input) => {
    const fail = (path, message) => {
        const error = new Error(message);
        error.code = EVIDENCE_SETTINGS_ERROR;
        error.details = { path };
        throw error;
    };

    if (!isPlainObject(input)) {
        fail('evidence', 'Evidence settings must be an object');
    }

    if (input.assignmentTypes !== undefined) {
        if (!isPlainObject(input.assignmentTypes)) {
            fail('evidence.assignmentTypes', 'Assignment types must be an object');
        }
        for (const [key, value] of Object.entries(input.assignmentTypes)) {
            if (!(key in DEFAULT_EVIDENCE_TYPE_MODE)) continue;
            if (!normalizeEvidenceTypeMode(value)) {
                fail(
                    `evidence.assignmentTypes.${key}`,
                    `The ${key} mode must be year_level, teaching_only or off`
                );
            }
        }
    }

    if (input.liveLessons !== undefined && !EVIDENCE_LIVE_LESSON_MODES.includes(input.liveLessons)) {
        fail('evidence.liveLessons', 'Live lesson evidence must be off, teaching_only or full');
    }

    if (input.readingLessons !== undefined && typeof input.readingLessons !== 'boolean') {
        fail('evidence.readingLessons', 'The reading lessons switch must be true or false');
    }
    if (input.gradebookMarks !== undefined && typeof input.gradebookMarks !== 'boolean') {
        fail('evidence.gradebookMarks', 'The gradebook marks switch must be true or false');
    }

    return true;
};

// Mastery and reporting policy defaults from the research report §C
// (docs/research/continuous-assessment-mastery-policy.md). Schools may adjust
// each value within the safe range; the level count is 3–5 with 4 as default.
export const LEVEL_COUNT_MIN = 3;
export const LEVEL_COUNT_MAX = 5;

const DEFAULT_ACADEMIC_EXCELLENCE_ASSESSMENT_POLICY = Object.freeze({
    levelCount: 4,
    meetsPercent: 80,
    developingPercent: 50,
    sufficiency: Object.freeze({
        instructionalMinPoints: 3,
        reportedMinPoints: 6,
        reportedMinOccasions: 2
    }),
    aggregation: 'latest',
    latestWeight: 0.65,
    consistencyLevelJump: 2,
    reassessment: Object.freeze({
        maxPerStandard: 2,
        scoring: 'latest',
        correctiveRequired: true
    })
});

export const ASSESSMENT_AGGREGATIONS = ['latest', 'decaying_average', 'median_last_3'];
export const REASSESSMENT_SCORINGS = ['latest', 'highest_of_last_two'];

const toIdString = (value) => {
    if (!value) return '';
    if (typeof value === 'string') return value.trim();
    if (value?._id) return String(value._id).trim();
    return String(value).trim();
};

const toNumberInRange = ({ value, fallback, min, max }) => {
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) return fallback;
    if (parsed < min) return min;
    if (parsed > max) return max;
    return parsed;
};

export const normalizeReteach = (input = {}) => ({
    wholeClassPercent: toNumberInRange({
        value: input.wholeClassPercent,
        fallback: DEFAULT_ACADEMIC_EXCELLENCE_RETEACH.wholeClassPercent,
        min: 1,
        max: 100
    }),
    wholeClassMinAssessedPercent: toNumberInRange({
        value: input.wholeClassMinAssessedPercent,
        fallback: DEFAULT_ACADEMIC_EXCELLENCE_RETEACH.wholeClassMinAssessedPercent,
        min: 1,
        max: 100
    }),
    wholeClassMinStudents: toIntegerInRange({
        value: input.wholeClassMinStudents,
        fallback: DEFAULT_ACADEMIC_EXCELLENCE_RETEACH.wholeClassMinStudents,
        min: 1,
        max: 50
    }),
    individualMaxStudents: toNumberInRange({
        value: input.individualMaxStudents,
        fallback: DEFAULT_ACADEMIC_EXCELLENCE_RETEACH.individualMaxStudents,
        min: 1,
        max: 50
    })
});

const toIntegerInRange = ({ value, fallback, min, max }) => {
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) return fallback;
    return Math.min(max, Math.max(min, Math.round(parsed)));
};

const normalizeAssessmentPolicy = (input = {}) => {
    const defaults = DEFAULT_ACADEMIC_EXCELLENCE_ASSESSMENT_POLICY;
    const meetsPercent = toNumberInRange({
        value: input.meetsPercent,
        fallback: defaults.meetsPercent,
        min: 70,
        max: 90
    });
    // The developing cut must stay below the meets cut or the bands overlap.
    const rawDeveloping = toNumberInRange({
        value: input.developingPercent,
        fallback: defaults.developingPercent,
        min: 40,
        max: 60
    });
    const developingPercent = rawDeveloping >= meetsPercent
        ? Math.max(40, meetsPercent - 10)
        : rawDeveloping;

    const aggregation = ASSESSMENT_AGGREGATIONS.includes(input.aggregation)
        ? input.aggregation
        : defaults.aggregation;
    const scoring = REASSESSMENT_SCORINGS.includes(input.reassessment?.scoring)
        ? input.reassessment.scoring
        : defaults.reassessment.scoring;
    const sufficiency = input.sufficiency || {};
    const reassessment = input.reassessment || {};

    return {
        levelCount: toIntegerInRange({
            value: input.levelCount,
            fallback: defaults.levelCount,
            min: LEVEL_COUNT_MIN,
            max: LEVEL_COUNT_MAX
        }),
        meetsPercent,
        developingPercent,
        sufficiency: {
            instructionalMinPoints: toIntegerInRange({
                value: sufficiency.instructionalMinPoints,
                fallback: defaults.sufficiency.instructionalMinPoints,
                min: 1,
                max: 6
            }),
            reportedMinPoints: toIntegerInRange({
                value: sufficiency.reportedMinPoints,
                fallback: defaults.sufficiency.reportedMinPoints,
                min: 4,
                max: 20
            }),
            reportedMinOccasions: toIntegerInRange({
                value: sufficiency.reportedMinOccasions,
                fallback: defaults.sufficiency.reportedMinOccasions,
                min: 1,
                max: 4
            })
        },
        aggregation,
        latestWeight: toNumberInRange({
            value: input.latestWeight,
            fallback: defaults.latestWeight,
            min: 0.5,
            max: 0.8
        }),
        consistencyLevelJump: toIntegerInRange({
            value: input.consistencyLevelJump,
            fallback: defaults.consistencyLevelJump,
            min: 1,
            max: 4
        }),
        reassessment: {
            // 0 means no cap (unlimited reassessments for the period).
            maxPerStandard: toIntegerInRange({
                value: reassessment.maxPerStandard,
                fallback: defaults.reassessment.maxPerStandard,
                min: 0,
                max: 10
            }),
            scoring,
            correctiveRequired: reassessment.correctiveRequired !== false
        }
    };
};

const normalizePolicyHistory = (history) => (Array.isArray(history)
    ? history
        .filter((entry) => entry && Array.isArray(entry.changes) && entry.changes.length > 0)
        .slice(-50)
        .map((entry) => ({
            at: entry.at ? new Date(entry.at) : null,
            by: toIdString(entry.by),
            changes: entry.changes.map((change) => ({
                path: String(change?.path || ''),
                from: change?.from === undefined ? null : change.from,
                to: change?.to === undefined ? null : change.to
            }))
        }))
    : []);

export const normalizeAcademicExcellenceSettings = (input = {}) => ({
    reteach: normalizeReteach(input.reteach || {}),
    evidence: normalizeEvidence(input.evidence || {}),
    assessmentPolicy: normalizeAssessmentPolicy(input.assessmentPolicy || {}),
    assessmentPolicyHistory: normalizePolicyHistory(input.assessmentPolicyHistory),
    teachingStatus: normalizeTeachingStatusSettings(input.teachingStatus || {})
});

export {
    DEFAULT_ACADEMIC_EXCELLENCE_RETEACH,
    DEFAULT_ACADEMIC_EXCELLENCE_EVIDENCE,
    DEFAULT_ACADEMIC_EXCELLENCE_ASSESSMENT_POLICY,
    normalizeEvidence,
    normalizeAssessmentPolicy,
    normalizePolicyHistory
};
