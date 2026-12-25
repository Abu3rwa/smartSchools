/**
 * Teaching status settings (Academic Excellence plan, Dec 2026, section 8).
 *
 * One school-wide default, with optional overrides per grade, per subject,
 * or per grade + subject. Reading is lenient (unknown or malformed values
 * fall back to the defaults so the settings page never breaks); updating is
 * strict (a supplied value that is not valid is rejected with its path).
 *
 * `useNewScoring` keeps the current teaching-status engine in charge until
 * the school switches it on, so saving these settings changes nothing that
 * teachers see today.
 */

export const TEACHING_STATUS_SETTINGS_ERROR = 'TEACHING_STATUS_SETTINGS_INVALID';

export const EVIDENCE_SOURCE_KEYS = Object.freeze([
    'live_lesson',
    'in_app',
    'google_form',
    'homework',
    'classwork',
    'quiz'
]);

/**
 * Free SkillPath practice. It is not one of the sources above: it is off
 * until a school turns it on, it only ever adds its weight to a teaching
 * status that real work already gives, and it has no report-level switch.
 */
export const SKILLPATH_SOURCE_KEY = 'skillpath';
export const SKILLPATH_DEFAULT_WEIGHT = 0.5;

export const EVIDENCE_RULES = Object.freeze(['live_plus_assignment', 'last_n_questions']);
export const SCORE_DISPLAYS = Object.freeze(['scale_0_4', 'percent']);
export const ABSENT_FROM_LIVE_RULES = Object.freeze(['last_two_assignments', 'early_read']);
export const PERIODS = Object.freeze(['semester', 'full_year']);
export const PRE_CHECK_RULES = Object.freeze(['ignore', 'count']);
export const ROUND_CLOSE_RULES = Object.freeze(['everyone_meets', 'share']);
export const REPORT_MISSING_WORK_RULES = Object.freeze(['left_out', 'zero']);

export const TEACHER_VIEW_SOURCES_MIN = 1;
export const TEACHER_VIEW_SOURCES_MAX = 5;

const allSources = (value) => Object.freeze(Object.fromEntries(EVIDENCE_SOURCE_KEYS.map((key) => [key, value])));

export const DEFAULT_TEACHING_STATUS_BASIC = Object.freeze({
    evidenceRule: 'live_plus_assignment',
    minQuestions: 10,
    minSources: 2,
    teacherViewDropdown: Object.freeze({ enabled: true, defaultSources: 2 }),
    staleWeeks: 4,
    scoreDisplay: 'scale_0_4',
    sources: Object.freeze({ ...allSources(true), [SKILLPATH_SOURCE_KEY]: false }),
    absentFromLive: 'last_two_assignments',
    reportSources: Object.freeze({ ...allSources(false), quiz: true }),
    reportPeriod: 'semester',
    meetsPercent: 75,
    standardsPeriod: 'full_year'
});

export const DEFAULT_TEACHING_STATUS_ADVANCED = Object.freeze({
    notYetPercent: 50,
    exceedsPercent: 90,
    sourceWeights: Object.freeze({ ...allSources(1), [SKILLPATH_SOURCE_KEY]: SKILLPATH_DEFAULT_WEIGHT }),
    weightQuestionTypes: true,
    requireProducedAnswer: true,
    preChecks: 'ignore',
    untaggedWarning: true,
    manualOverride: true,
    roundCloseRule: 'everyone_meets',
    roundCloseSharePercent: 80,
    // Share of the class that needs a score before a standard can read
    // "On track". No fixed student count, so small classes are not blocked.
    coverageMinPercent: 60,
    roundsBeforeFlag: 2,
    flagReminderDays: 3,
    escalateToCoordinator: false,
    escalateAfterDays: 7,
    aiPracticeReviewRequired: true,
    reportMissingWork: 'left_out',
    reportNewerQuizzesWeighMore: false
});

export const DEFAULT_TEACHING_STATUS = Object.freeze({
    useNewScoring: false,
    basic: DEFAULT_TEACHING_STATUS_BASIC,
    advanced: DEFAULT_TEACHING_STATUS_ADVANCED,
    overrides: Object.freeze([])
});

// Field rules shared by the lenient reader and the strict validator.
const INTEGER = (min, max) => ({ kind: 'integer', min, max });
const NUMBER = (min, max) => ({ kind: 'number', min, max });
const ENUM = (values) => ({ kind: 'enum', values });
const BOOLEAN = { kind: 'boolean' };
const SOURCE_FLAGS = { kind: 'sourceFlags' };
const TEACHING_SOURCE_FLAGS = { kind: 'sourceFlags', withSkillpath: true };
const SOURCE_WEIGHTS = { kind: 'sourceWeights', min: 0, max: 5, withSkillpath: true };
const sourceKeysOf = (rule) => (rule.withSkillpath ? [...EVIDENCE_SOURCE_KEYS, SKILLPATH_SOURCE_KEY] : EVIDENCE_SOURCE_KEYS);

const BASIC_RULES = {
    evidenceRule: ENUM(EVIDENCE_RULES),
    minQuestions: INTEGER(1, 50),
    minSources: INTEGER(1, 5),
    staleWeeks: INTEGER(1, 52),
    scoreDisplay: ENUM(SCORE_DISPLAYS),
    sources: TEACHING_SOURCE_FLAGS,
    absentFromLive: ENUM(ABSENT_FROM_LIVE_RULES),
    reportSources: SOURCE_FLAGS,
    reportPeriod: ENUM(PERIODS),
    meetsPercent: NUMBER(51, 89),
    standardsPeriod: ENUM(PERIODS)
};

const ADVANCED_RULES = {
    notYetPercent: NUMBER(1, 88),
    exceedsPercent: NUMBER(52, 100),
    sourceWeights: SOURCE_WEIGHTS,
    weightQuestionTypes: BOOLEAN,
    requireProducedAnswer: BOOLEAN,
    preChecks: ENUM(PRE_CHECK_RULES),
    untaggedWarning: BOOLEAN,
    manualOverride: BOOLEAN,
    roundCloseRule: ENUM(ROUND_CLOSE_RULES),
    roundCloseSharePercent: INTEGER(50, 100),
    coverageMinPercent: INTEGER(1, 100),
    roundsBeforeFlag: INTEGER(1, 5),
    flagReminderDays: INTEGER(1, 30),
    escalateToCoordinator: BOOLEAN,
    escalateAfterDays: INTEGER(1, 60),
    aiPracticeReviewRequired: BOOLEAN,
    reportMissingWork: ENUM(REPORT_MISSING_WORK_RULES),
    reportNewerQuizzesWeighMore: BOOLEAN
};

const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

// Lenient read of one value: null means "not usable, take the fallback".
const readValue = (rule, value) => {
    switch (rule.kind) {
        case 'integer': {
            const number = Number(value);
            if (value === null || value === '' || !Number.isFinite(number)) return null;
            return clamp(Math.round(number), rule.min, rule.max);
        }
        case 'number': {
            const number = Number(value);
            if (value === null || value === '' || !Number.isFinite(number)) return null;
            return clamp(Math.round(number * 100) / 100, rule.min, rule.max);
        }
        case 'enum':
            return rule.values.includes(value) ? value : null;
        case 'boolean':
            return typeof value === 'boolean' ? value : null;
        default:
            return null;
    }
};

const readSourceMap = (rule, value, fallback) => {
    const source = isPlainObject(value) ? value : {};
    const result = {};
    for (const key of sourceKeysOf(rule)) {
        if (rule.kind === 'sourceFlags') {
            result[key] = typeof source[key] === 'boolean' ? source[key] : fallback[key];
        } else {
            const number = Number(source[key]);
            result[key] = source[key] === null || source[key] === '' || !Number.isFinite(number)
                ? fallback[key]
                : clamp(Math.round(number * 100) / 100, rule.min, rule.max);
        }
    }
    return result;
};

const readGroup = (rules, input, fallback) => {
    const source = isPlainObject(input) ? input : {};
    const result = {};
    for (const [key, rule] of Object.entries(rules)) {
        if (rule.kind === 'sourceFlags' || rule.kind === 'sourceWeights') {
            result[key] = readSourceMap(rule, source[key], fallback[key]);
        } else {
            const value = readValue(rule, source[key]);
            result[key] = value === null ? fallback[key] : value;
        }
    }
    return result;
};

const readTeacherViewDropdown = (input, fallback) => {
    const source = isPlainObject(input) ? input : {};
    const defaultSources = readValue(INTEGER(TEACHER_VIEW_SOURCES_MIN, TEACHER_VIEW_SOURCES_MAX), source.defaultSources);
    return {
        enabled: typeof source.enabled === 'boolean' ? source.enabled : fallback.enabled,
        defaultSources: defaultSources === null ? fallback.defaultSources : defaultSources
    };
};

// The bands must stay in order (Not yet < Meets < Exceeds) or the statuses
// overlap. On read an out-of-order set falls back to the defaults' spacing.
const orderBands = (basic, advanced) => {
    const meets = basic.meetsPercent;
    let notYet = advanced.notYetPercent;
    let exceeds = advanced.exceedsPercent;
    if (notYet >= meets) notYet = Math.max(1, meets - 25);
    if (exceeds <= meets) exceeds = Math.min(100, meets + 15);
    return { ...advanced, notYetPercent: notYet, exceedsPercent: exceeds };
};

const normalizeBasic = (input, fallback = DEFAULT_TEACHING_STATUS_BASIC) => {
    const basic = readGroup(BASIC_RULES, input, fallback);
    basic.teacherViewDropdown = readTeacherViewDropdown(input?.teacherViewDropdown, fallback.teacherViewDropdown);
    return basic;
};

const toIdString = (value) => {
    if (!value) return '';
    if (typeof value === 'string') return value.trim();
    if (value?._id) return String(value._id).trim();
    return String(value).trim();
};

// An override stores only the fields it changes; everything else comes from
// the school default when the settings are resolved.
const pickDefined = (rules, input, { allowDropdown = false } = {}) => {
    const source = isPlainObject(input) ? input : {};
    const result = {};
    for (const [key, rule] of Object.entries(rules)) {
        if (!(key in source)) continue;
        if (rule.kind === 'sourceFlags' || rule.kind === 'sourceWeights') {
            if (isPlainObject(source[key])) result[key] = source[key];
        } else {
            const value = readValue(rule, source[key]);
            if (value !== null) result[key] = value;
        }
    }
    if (allowDropdown && isPlainObject(source.teacherViewDropdown)) {
        result.teacherViewDropdown = source.teacherViewDropdown;
    }
    return result;
};

const normalizeOverride = (input) => {
    if (!isPlainObject(input)) return null;
    const gradeLevel = String(input.gradeLevel ?? '').trim().slice(0, 40);
    const subjectId = toIdString(input.subjectId);
    if (!gradeLevel && !subjectId) return null;
    return {
        gradeLevel,
        subjectId,
        basic: pickDefined(BASIC_RULES, input.basic, { allowDropdown: true }),
        advanced: pickDefined(ADVANCED_RULES, input.advanced)
    };
};

const MAX_OVERRIDES = 100;

export const normalizeTeachingStatusSettings = (input = {}) => {
    const source = isPlainObject(input) ? input : {};
    const basic = normalizeBasic(source.basic);
    const advanced = orderBands(basic, readGroup(ADVANCED_RULES, source.advanced, DEFAULT_TEACHING_STATUS_ADVANCED));
    const seen = new Set();
    const overrides = [];
    for (const entry of Array.isArray(source.overrides) ? source.overrides : []) {
        const override = normalizeOverride(entry);
        if (!override) continue;
        const key = `${override.gradeLevel}|${override.subjectId}`;
        if (seen.has(key)) continue;
        seen.add(key);
        overrides.push(override);
        if (overrides.length >= MAX_OVERRIDES) break;
    }
    return {
        useNewScoring: source.useNewScoring === true,
        basic,
        advanced,
        overrides
    };
};

const fail = (path, message) => {
    const error = new Error(message);
    error.code = TEACHING_STATUS_SETTINGS_ERROR;
    error.statusCode = 400;
    error.details = { path };
    throw error;
};

const validateSourceMap = (rule, value, path) => {
    if (!isPlainObject(value)) fail(path, 'Expected one value per evidence source');
    for (const [key, entry] of Object.entries(value)) {
        if (!sourceKeysOf(rule).includes(key)) fail(`${path}.${key}`, `Unknown evidence source ${key}`);
        if (rule.kind === 'sourceFlags' && typeof entry !== 'boolean') {
            fail(`${path}.${key}`, 'Each source must be switched on or off');
        }
        if (rule.kind === 'sourceWeights') {
            const number = Number(entry);
            if (!Number.isFinite(number) || number < rule.min || number > rule.max) {
                fail(`${path}.${key}`, `Each source weight must be between ${rule.min} and ${rule.max}`);
            }
        }
    }
};

const validateGroup = (rules, input, path) => {
    if (input === undefined) return;
    if (!isPlainObject(input)) fail(path, 'Expected an object');
    for (const [key, value] of Object.entries(input)) {
        const rule = rules[key];
        const fieldPath = `${path}.${key}`;
        if (key === 'teacherViewDropdown' && rules === BASIC_RULES) {
            if (!isPlainObject(value)) fail(fieldPath, 'Expected an object');
            if (value.enabled !== undefined && typeof value.enabled !== 'boolean') {
                fail(`${fieldPath}.enabled`, 'The dropdown switch must be true or false');
            }
            if (value.defaultSources !== undefined) {
                const number = Number(value.defaultSources);
                if (!Number.isInteger(number) || number < TEACHER_VIEW_SOURCES_MIN || number > TEACHER_VIEW_SOURCES_MAX) {
                    fail(`${fieldPath}.defaultSources`, 'The default must be a whole number from 1 to 5');
                }
            }
            continue;
        }
        if (!rule) fail(fieldPath, `Unknown setting ${key}`);
        if (rule.kind === 'sourceFlags' || rule.kind === 'sourceWeights') {
            validateSourceMap(rule, value, fieldPath);
            continue;
        }
        if (rule.kind === 'enum' && !rule.values.includes(value)) {
            fail(fieldPath, `Must be one of: ${rule.values.join(', ')}`);
        }
        if (rule.kind === 'boolean' && typeof value !== 'boolean') {
            fail(fieldPath, 'Must be true or false');
        }
        if (rule.kind === 'integer' || rule.kind === 'number') {
            const number = Number(value);
            if (value === null || value === '' || !Number.isFinite(number)) fail(fieldPath, 'Must be a number');
            if (rule.kind === 'integer' && !Number.isInteger(number)) fail(fieldPath, 'Must be a whole number');
            if (number < rule.min || number > rule.max) fail(fieldPath, `Must be between ${rule.min} and ${rule.max}`);
        }
    }
};

/**
 * Strict check of an update. Throws a 400 error naming the first bad path.
 * `current` is the stored (normalised) settings, used to check the band order
 * after the update is merged.
 */
export const validateTeachingStatusUpdate = (input, current = DEFAULT_TEACHING_STATUS) => {
    if (!isPlainObject(input)) fail('teachingStatus', 'Teaching status settings must be an object');
    if (input.useNewScoring !== undefined && typeof input.useNewScoring !== 'boolean') {
        fail('teachingStatus.useNewScoring', 'Must be true or false');
    }
    validateGroup(BASIC_RULES, input.basic, 'teachingStatus.basic');
    validateGroup(ADVANCED_RULES, input.advanced, 'teachingStatus.advanced');

    const meets = Number(input.basic?.meetsPercent ?? current.basic?.meetsPercent ?? DEFAULT_TEACHING_STATUS_BASIC.meetsPercent);
    const notYet = Number(input.advanced?.notYetPercent ?? current.advanced?.notYetPercent ?? DEFAULT_TEACHING_STATUS_ADVANCED.notYetPercent);
    const exceeds = Number(input.advanced?.exceedsPercent ?? current.advanced?.exceedsPercent ?? DEFAULT_TEACHING_STATUS_ADVANCED.exceedsPercent);
    if (!(notYet < meets && meets < exceeds)) {
        fail('teachingStatus.advanced.notYetPercent', 'The cut-offs must go up: Not yet below Meets, and Meets below Exceeds');
    }

    if (input.overrides !== undefined) {
        if (!Array.isArray(input.overrides)) fail('teachingStatus.overrides', 'Overrides must be a list');
        if (input.overrides.length > MAX_OVERRIDES) fail('teachingStatus.overrides', `At most ${MAX_OVERRIDES} overrides`);
        input.overrides.forEach((entry, index) => {
            const path = `teachingStatus.overrides.${index}`;
            if (!isPlainObject(entry)) fail(path, 'Each override must be an object');
            if (!String(entry.gradeLevel ?? '').trim() && !toIdString(entry.subjectId)) {
                fail(path, 'An override needs a grade, a subject, or both');
            }
            validateGroup(BASIC_RULES, entry.basic, `${path}.basic`);
            validateGroup(ADVANCED_RULES, entry.advanced, `${path}.advanced`);
            // An override's cut-offs, read over the school default, must
            // still go up in order.
            const overrideMeets = Number(entry.basic?.meetsPercent ?? meets);
            const overrideNotYet = Number(entry.advanced?.notYetPercent ?? notYet);
            const overrideExceeds = Number(entry.advanced?.exceedsPercent ?? exceeds);
            if (!(overrideNotYet < overrideMeets && overrideMeets < overrideExceeds)) {
                fail(`${path}.advanced.notYetPercent`, 'The cut-offs must go up: Not yet below Meets, and Meets below Exceeds');
            }
        });
    }
    return true;
};

/**
 * Merge an update into the stored settings. Omitted fields keep their stored
 * value; a supplied `overrides` list replaces the stored list.
 */
export const mergeTeachingStatusUpdate = (current = {}, update = {}) => {
    const base = normalizeTeachingStatusSettings(current);
    if (!isPlainObject(update)) return base;
    const basicUpdate = isPlainObject(update.basic) ? update.basic : {};
    return normalizeTeachingStatusSettings({
        useNewScoring: update.useNewScoring ?? base.useNewScoring,
        basic: {
            ...base.basic,
            ...basicUpdate,
            teacherViewDropdown: { ...base.basic.teacherViewDropdown, ...(basicUpdate.teacherViewDropdown || {}) },
            sources: { ...base.basic.sources, ...(basicUpdate.sources || {}) },
            reportSources: { ...base.basic.reportSources, ...(basicUpdate.reportSources || {}) }
        },
        advanced: {
            ...base.advanced,
            ...(isPlainObject(update.advanced) ? update.advanced : {}),
            sourceWeights: { ...base.advanced.sourceWeights, ...(update.advanced?.sourceWeights || {}) }
        },
        overrides: Array.isArray(update.overrides) ? update.overrides : base.overrides
    });
};

const overrideRank = (override) => (override.gradeLevel ? 1 : 0) + (override.subjectId ? 2 : 0);

const applyOverride = (settings, override) => {
    const basicUpdate = override.basic || {};
    return {
        ...settings,
        basic: normalizeBasic({
            ...settings.basic,
            ...basicUpdate,
            teacherViewDropdown: { ...settings.basic.teacherViewDropdown, ...(basicUpdate.teacherViewDropdown || {}) },
            sources: { ...settings.basic.sources, ...(basicUpdate.sources || {}) },
            reportSources: { ...settings.basic.reportSources, ...(basicUpdate.reportSources || {}) }
        }, settings.basic),
        advanced: readGroup(ADVANCED_RULES, {
            ...settings.advanced,
            ...(override.advanced || {}),
            sourceWeights: { ...settings.advanced.sourceWeights, ...(override.advanced?.sourceWeights || {}) }
        }, settings.advanced)
    };
};

/**
 * The settings that apply to one class's subject: the school default, then a
 * grade override, then a subject override, then a grade + subject override
 * (the most specific wins for each field it sets).
 */
export const resolveTeachingStatusSettings = (stored = {}, { gradeLevel = '', subjectId = '' } = {}) => {
    const settings = normalizeTeachingStatusSettings(stored);
    const grade = String(gradeLevel ?? '').trim();
    const subject = toIdString(subjectId);
    const matching = settings.overrides
        .filter((override) => (
            (!override.gradeLevel || override.gradeLevel === grade)
            && (!override.subjectId || override.subjectId === subject)
        ))
        .sort((a, b) => overrideRank(a) - overrideRank(b));

    let resolved = { useNewScoring: settings.useNewScoring, basic: settings.basic, advanced: settings.advanced };
    for (const override of matching) {
        resolved = applyOverride(resolved, override);
    }
    resolved.advanced = orderBands(resolved.basic, resolved.advanced);
    return {
        ...resolved,
        appliedOverrides: matching.map((override) => ({
            gradeLevel: override.gradeLevel,
            subjectId: override.subjectId
        }))
    };
};

// Flattened leaf paths, used to record what changed in the policy history.
export const flattenTeachingStatus = (settings = {}) => {
    const flat = {};
    const walk = (value, prefix) => {
        if (isPlainObject(value)) {
            for (const [key, entry] of Object.entries(value)) walk(entry, prefix ? `${prefix}.${key}` : key);
            return;
        }
        if (Array.isArray(value)) {
            flat[prefix] = JSON.stringify(value);
            return;
        }
        flat[prefix] = value;
    };
    walk(settings, 'teachingStatus');
    return flat;
};
