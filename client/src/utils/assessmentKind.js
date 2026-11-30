export const ASSESSMENT_KIND = {
    STANDARDS_PRACTICE: 'standards_practice',
    STANDARDS_TEST: 'standards_test',
    GENERAL_TEST: 'general_test',
    GRAMMAR_TEST: 'grammar_test',
    WRITING: 'writing'
};

export const ASSESSMENT_KIND_VALUES = Object.values(ASSESSMENT_KIND);

const LABEL_KEY_BY_KIND = {
    [ASSESSMENT_KIND.STANDARDS_PRACTICE]: 'assessmentKinds.standards_practice',
    [ASSESSMENT_KIND.STANDARDS_TEST]: 'assessmentKinds.standards_test',
    [ASSESSMENT_KIND.GENERAL_TEST]: 'assessmentKinds.general_test',
    [ASSESSMENT_KIND.GRAMMAR_TEST]: 'assessmentKinds.grammar_test',
    [ASSESSMENT_KIND.WRITING]: 'assessmentKinds.writing'
};

export const getAssessmentKindLabelKey = (kind) =>
    LABEL_KEY_BY_KIND[kind] || 'assessmentKinds.unknown';

export const isHiddenStandardKind = (kind) =>
    kind === ASSESSMENT_KIND.GENERAL_TEST || kind === ASSESSMENT_KIND.GRAMMAR_TEST;

export const isGradedKind = (kind) =>
    kind === ASSESSMENT_KIND.STANDARDS_TEST ||
    kind === ASSESSMENT_KIND.GENERAL_TEST ||
    kind === ASSESSMENT_KIND.GRAMMAR_TEST;