import School from '../models/School.js';
import {
    normalizeAcademicExcellenceSettings,
    normalizeAssessmentPolicy,
    normalizeEvidence,
    normalizeReteach,
    validateEvidenceSettings
} from '../utils/academicExcellenceSettings.js';
import {
    flattenTeachingStatus,
    mergeTeachingStatusUpdate,
    resolveTeachingStatusSettings,
    validateTeachingStatusUpdate
} from '../utils/teachingStatusSettings.js';

const MAX_POLICY_HISTORY = 50;

export const getSchoolAcademicExcellenceSettings = async (schoolId) => {
    const school = await School.findById(schoolId).select('settings.academicExcellence').lean();
    if (!school) return null;
    return normalizeAcademicExcellenceSettings(school?.settings?.academicExcellence || {});
};

export const updateSchoolAcademicExcellenceSettings = async (schoolId, updates = {}, options = {}) => {
    const school = await School.findById(schoolId);
    if (!school) return null;

    if (updates.evidence !== undefined) {
        validateEvidenceSettings(updates.evidence);
    }

    const current = normalizeAcademicExcellenceSettings(school?.settings?.academicExcellence || {});
    if (updates.teachingStatus !== undefined) {
        validateTeachingStatusUpdate(updates.teachingStatus, current.teachingStatus);
    }
    const nextTeachingStatus = updates.teachingStatus !== undefined
        ? mergeTeachingStatusUpdate(current.teachingStatus, updates.teachingStatus)
        : current.teachingStatus;
    const teachingStatusChanges = diffFlat(
        flattenTeachingStatus(current.teachingStatus),
        flattenTeachingStatus(nextTeachingStatus)
    );
    const nextPolicy = normalizeAssessmentPolicy({
        ...current.assessmentPolicy,
        ...(updates.assessmentPolicy || {}),
        sufficiency: {
            ...current.assessmentPolicy?.sufficiency,
            ...(updates.assessmentPolicy?.sufficiency || {})
        },
        reassessment: {
            ...current.assessmentPolicy?.reassessment,
            ...(updates.assessmentPolicy?.reassessment || {})
        }
    });
    const policyChanges = diffPolicy(current.assessmentPolicy, nextPolicy);
    // Normalise before diffing so a legacy boolean update is recorded as the
    // mode it becomes, not as a raw true/false.
    const nextEvidence = normalizeEvidence(normalizeEvidenceMerge(current.evidence, updates.evidence));
    const evidenceChanges = diffByPaths(current.evidence, nextEvidence, EVIDENCE_PATHS);
    const nextReteach = normalizeReteach({ ...current.reteach, ...(updates.reteach || {}) });
    const reteachChanges = diffByPaths({ reteach: current.reteach }, { reteach: nextReteach }, RETEACH_PATHS);
    const changes = [...policyChanges, ...evidenceChanges, ...teachingStatusChanges, ...reteachChanges];
    const history = current.assessmentPolicyHistory || [];

    const merged = {
        ...current,
        ...updates,
        reteach: nextReteach,
        evidence: nextEvidence,
        assessmentPolicy: nextPolicy,
        teachingStatus: nextTeachingStatus,
        assessmentPolicyHistory: changes.length > 0
            ? [...history, {
                at: new Date(),
                by: options.updatedBy || null,
                changes
            }].slice(-MAX_POLICY_HISTORY)
            : history
    };

    school.settings = school.settings || {};
    school.settings.academicExcellence = normalizeAcademicExcellenceSettings(merged);
    if (typeof school.markModified === 'function') {
        school.markModified('settings.academicExcellence.teachingStatus');
    }
    await school.save();

    return normalizeAcademicExcellenceSettings(school.settings.academicExcellence);
};

const POLICY_PATHS = [
    'levelCount',
    'meetsPercent',
    'developingPercent',
    'sufficiency.instructionalMinPoints',
    'sufficiency.reportedMinPoints',
    'sufficiency.reportedMinOccasions',
    'aggregation',
    'latestWeight',
    'consistencyLevelJump',
    'reassessment.maxPerStandard',
    'reassessment.scoring',
    'reassessment.correctiveRequired'
];

const RETEACH_PATHS = ['reteach.wholeClassMinAssessedPercent', 'reteach.wholeClassMinStudents'];

const EVIDENCE_PATHS = [
    'assignmentTypes.quiz',
    'assignmentTypes.test',
    'assignmentTypes.homework',
    'assignmentTypes.classwork',
    'assignmentTypes.project',
    'liveLessons',
    'readingLessons',
    'gradebookMarks'
];

const readPath = (source, path) => path.split('.').reduce(
    (value, key) => (value === null || value === undefined ? undefined : value[key]),
    source
);

// Records only real changes so a repeated save does not fill the history.
const diffByPaths = (before = {}, after = {}, paths = []) => paths
    .map((path) => ({ path, from: readPath(before, path), to: readPath(after, path) }))
    .filter((change) => change.from !== change.to);

const diffPolicy = (before = {}, after = {}) => diffByPaths(before, after, POLICY_PATHS);

const diffFlat = (before = {}, after = {}) => {
    const paths = new Set([...Object.keys(before), ...Object.keys(after)]);
    return [...paths]
        .map((path) => ({ path, from: before[path] ?? null, to: after[path] ?? null }))
        .filter((change) => change.from !== change.to);
};

// An omitted evidence field keeps its current value; a supplied one replaces
// it (the union validator has already rejected anything invalid).
const normalizeEvidenceMerge = (current = {}, update) => {
    if (!update) return current;
    return {
        ...current,
        ...update,
        assignmentTypes: {
            ...(current?.assignmentTypes || {}),
            ...(update?.assignmentTypes || {})
        }
    };
};

export const getEffectiveReteachSettings = async (schoolId) => {
    const settings = await getSchoolAcademicExcellenceSettings(schoolId);
    return settings?.reteach || normalizeAcademicExcellenceSettings({}).reteach;
};

export const getEffectiveAssessmentPolicy = async (schoolId) => {
    const settings = await getSchoolAcademicExcellenceSettings(schoolId);
    return settings?.assessmentPolicy || normalizeAssessmentPolicy({});
};

export const getEffectiveEvidenceSettings = async (schoolId) => {
    const settings = await getSchoolAcademicExcellenceSettings(schoolId);
    return settings?.evidence || normalizeAcademicExcellenceSettings({}).evidence;
};

/**
 * Teaching status settings for one class subject: the school default with any
 * grade / subject overrides applied.
 */
export const getEffectiveTeachingStatusSettings = async (schoolId, { gradeLevel = '', subjectId = '' } = {}) => {
    const settings = await getSchoolAcademicExcellenceSettings(schoolId);
    return resolveTeachingStatusSettings(settings?.teachingStatus || {}, { gradeLevel, subjectId });
};

export default {
    getEffectiveTeachingStatusSettings,
    getSchoolAcademicExcellenceSettings,
    updateSchoolAcademicExcellenceSettings,
    getEffectiveReteachSettings,
    getEffectiveEvidenceSettings,
    getEffectiveAssessmentPolicy
};
