import { normalizeEvidence } from '../../../utils/academicExcellenceSettings.js';

// Assignment types the school can set a mode for (D1 / Q11). A gradebook
// category that is not one of these is never an assessment type, so it is not
// evidence at all.
const ASSIGNMENT_TYPE_KEYS = ['quiz', 'test', 'homework', 'classwork', 'project'];

export const evidenceSettings = (evidence) => normalizeEvidence(evidence || {});

export const assignmentTypeKeyForCategory = (category) => {
    const key = String(category || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
    return ASSIGNMENT_TYPE_KEYS.includes(key) ? key : null;
};

// One function returns the stored mode for a type key: year_level,
// teaching_only, off, or null when the category is not an assessment type.
export const evidenceModeForType = (evidence, category) => {
    const key = assignmentTypeKeyForCategory(category);
    if (!key) return null;
    return evidenceSettings(evidence).assignmentTypes[key];
};

// One function turns a mode into how a row should be recorded. Year level
// rows are summative and reach the reported level; teaching-only rows are
// formative and flagged so they never set the year level; an off type makes
// no row at all.
export const rowFlagsForMode = (mode) => {
    if (mode === 'year_level') {
        return { include: true, purpose: 'summative', teachingOnly: false };
    }
    if (mode === 'teaching_only') {
        return { include: true, purpose: 'formative', teachingOnly: true };
    }
    return { include: false, purpose: null, teachingOnly: false };
};

// Kept behaviour-compatible: an omission reads as the defaults, so a source
// called directly in a test or a legacy caller never silently changes what
// counts. A type counts whenever its mode is not off.
export const isEvidenceTypeEnabled = (evidence, category) => {
    const mode = evidenceModeForType(evidence, category);
    return mode !== null && mode !== 'off';
};

export const liveLessonEvidenceMode = (evidence) => evidenceSettings(evidence).liveLessons;

export const readingLessonsEnabled = (evidence) => evidenceSettings(evidence).readingLessons;

export const gradebookMarksEnabled = (evidence) => evidenceSettings(evidence).gradebookMarks === true;

export default {
    evidenceSettings,
    assignmentTypeKeyForCategory,
    evidenceModeForType,
    rowFlagsForMode,
    isEvidenceTypeEnabled,
    liveLessonEvidenceMode,
    readingLessonsEnabled,
    gradebookMarksEnabled
};
