const DEFAULT_ACADEMIC_EXCELLENCE_THRESHOLDS = Object.freeze({
    objectiveWeakThreshold: 70,
    masteryThreshold: 85,
    repeatedWeakCount: 2,
    repeatedWeakWindowDays: 30,
    classWideWeakThreshold: 40
});

const DEFAULT_ACADEMIC_EXCELLENCE_NOTIFICATION_DEFAULTS = Object.freeze({
    onTaskCompleted: true,
    onObjectiveMastered: true,
    onStudentStruggling: true,
    onWeeklyDigest: true,
    channels: {
        inApp: true,
        email: false,
        push: false
    }
});

const DEFAULT_ACADEMIC_EXCELLENCE_BEHAVIOR = Object.freeze({
    autoSyncOnGradeSave: true,
    taskDueDateDefault: 7,
    maxTasksPerObjective: 5
});

const DEFAULT_ACADEMIC_EXCELLENCE_TRACKING_MODE = 'objectives';

// Proposed reteach response thresholds (design §6): at or above this share of
// assessed students not yet → whole class; up to this many → individual;
// between → small group.
const DEFAULT_ACADEMIC_EXCELLENCE_RETEACH = Object.freeze({
    wholeClassPercent: 50,
    individualMaxStudents: 3
});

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

const normalizeThresholds = (input = {}) => ({
    objectiveWeakThreshold: toNumberInRange({
        value: input.objectiveWeakThreshold,
        fallback: DEFAULT_ACADEMIC_EXCELLENCE_THRESHOLDS.objectiveWeakThreshold,
        min: 1,
        max: 100
    }),
    masteryThreshold: toNumberInRange({
        value: input.masteryThreshold,
        fallback: DEFAULT_ACADEMIC_EXCELLENCE_THRESHOLDS.masteryThreshold,
        min: 1,
        max: 100
    }),
    repeatedWeakCount: toNumberInRange({
        value: input.repeatedWeakCount,
        fallback: DEFAULT_ACADEMIC_EXCELLENCE_THRESHOLDS.repeatedWeakCount,
        min: 1,
        max: 20
    }),
    repeatedWeakWindowDays: toNumberInRange({
        value: input.repeatedWeakWindowDays,
        fallback: DEFAULT_ACADEMIC_EXCELLENCE_THRESHOLDS.repeatedWeakWindowDays,
        min: 1,
        max: 365
    }),
    classWideWeakThreshold: toNumberInRange({
        value: input.classWideWeakThreshold,
        fallback: DEFAULT_ACADEMIC_EXCELLENCE_THRESHOLDS.classWideWeakThreshold,
        min: 1,
        max: 100
    })
});

const normalizeOverride = (override = {}) => ({
    class: toIdString(override.class),
    subject: toIdString(override.subject),
    thresholds: normalizeThresholds(override.thresholds || {})
});

const normalizeChannels = (channels = {}) => ({
    inApp: channels.inApp !== false,
    email: channels.email === true,
    push: channels.push === true
});

const normalizeNotificationDefaults = (input = {}) => ({
    onTaskCompleted: input.onTaskCompleted !== false,
    onObjectiveMastered: input.onObjectiveMastered !== false,
    onStudentStruggling: input.onStudentStruggling !== false,
    onWeeklyDigest: input.onWeeklyDigest !== false,
    channels: normalizeChannels(input.channels || {})
});

const normalizeBehavior = (input = {}) => ({
    autoSyncOnGradeSave: input.autoSyncOnGradeSave !== false,
    taskDueDateDefault: toNumberInRange({
        value: input.taskDueDateDefault,
        fallback: DEFAULT_ACADEMIC_EXCELLENCE_BEHAVIOR.taskDueDateDefault,
        min: 1,
        max: 60
    }),
    maxTasksPerObjective: toNumberInRange({
        value: input.maxTasksPerObjective,
        fallback: DEFAULT_ACADEMIC_EXCELLENCE_BEHAVIOR.maxTasksPerObjective,
        min: 1,
        max: 50
    })
});

const normalizeTrackingMode = (value) => {
    const mode = String(value || '').trim().toLowerCase();
    if (mode === 'standards') return 'standards';
    if (mode === 'objectives') return 'objectives';
    return DEFAULT_ACADEMIC_EXCELLENCE_TRACKING_MODE;
};

const normalizeReteach = (input = {}) => ({
    wholeClassPercent: toNumberInRange({
        value: input.wholeClassPercent,
        fallback: DEFAULT_ACADEMIC_EXCELLENCE_RETEACH.wholeClassPercent,
        min: 1,
        max: 100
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
    enabled: input.enabled !== false,
    studentDashboardEnabled: input.studentDashboardEnabled !== false,
    practiceTasksEnabled: input.practiceTasksEnabled !== false,
    selfInitiatedPracticeEnabled: input.selfInitiatedPracticeEnabled !== false,
    trackingMode: normalizeTrackingMode(input.trackingMode),
    thresholds: normalizeThresholds(input.thresholds || {}),
    reteach: normalizeReteach(input.reteach || {}),
    assessmentPolicy: normalizeAssessmentPolicy(input.assessmentPolicy || {}),
    assessmentPolicyHistory: normalizePolicyHistory(input.assessmentPolicyHistory),
    overrides: Array.isArray(input.overrides)
        ? input.overrides
            .map(normalizeOverride)
            .filter((item) => item.class || item.subject)
        : [],
    notificationDefaults: normalizeNotificationDefaults(input.notificationDefaults || DEFAULT_ACADEMIC_EXCELLENCE_NOTIFICATION_DEFAULTS),
    ...normalizeBehavior(input)
});

export {
    DEFAULT_ACADEMIC_EXCELLENCE_THRESHOLDS,
    DEFAULT_ACADEMIC_EXCELLENCE_NOTIFICATION_DEFAULTS,
    DEFAULT_ACADEMIC_EXCELLENCE_BEHAVIOR,
    DEFAULT_ACADEMIC_EXCELLENCE_TRACKING_MODE,
    DEFAULT_ACADEMIC_EXCELLENCE_RETEACH,
    DEFAULT_ACADEMIC_EXCELLENCE_ASSESSMENT_POLICY,
    normalizeAssessmentPolicy,
    normalizePolicyHistory
};
