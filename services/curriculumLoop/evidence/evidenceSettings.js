import { normalizeEvidence } from '../../../utils/academicExcellenceSettings.js';

// Assignment types the school can switch on or off (Q11). A gradebook category
// that is not one of these is never an assessment type, so it is not evidence.
const ASSIGNMENT_TYPE_KEYS = ['quiz', 'test', 'homework', 'classwork', 'project'];

export const evidenceSettings = (evidence) => normalizeEvidence(evidence || {});

export const assignmentTypeKeyForCategory = (category) => {
    const key = String(category || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
    return ASSIGNMENT_TYPE_KEYS.includes(key) ? key : null;
};

// An omitted settings block reads as the defaults, so a source called directly
// in a test or a legacy caller never silently changes what counts.
export const isEvidenceTypeEnabled = (evidence, category) => {
    const key = assignmentTypeKeyForCategory(category);
    if (!key) return false;
    return evidenceSettings(evidence).assignmentTypes[key] === true;
};

export const liveLessonEvidenceMode = (evidence) => evidenceSettings(evidence).liveLessons;

export const gradebookMarksEnabled = (evidence) => evidenceSettings(evidence).gradebookMarks === true;

export default {
    evidenceSettings,
    assignmentTypeKeyForCategory,
    isEvidenceTypeEnabled,
    liveLessonEvidenceMode,
    gradebookMarksEnabled
};
