import assert from 'node:assert/strict';
import test from 'node:test';
import {
    ASSESSMENT_KIND,
    ASSESSMENT_KIND_VALUES,
    getAssessmentKindLabelKey,
    isHiddenStandardKind,
    isGradedKind
} from './assessmentKind.js';

test('every assessment kind has a label key', () => {
    for (const kind of ASSESSMENT_KIND_VALUES) {
        assert.equal(getAssessmentKindLabelKey(kind), `assessmentKinds.${kind}`);
    }
    assert.equal(getAssessmentKindLabelKey('mystery'), 'assessmentKinds.unknown');
    assert.equal(getAssessmentKindLabelKey(undefined), 'assessmentKinds.unknown');
});

test('the kinds cover practice, standards test, general, grammar and writing', () => {
    assert.deepEqual(
        [...ASSESSMENT_KIND_VALUES].sort(),
        ['general_test', 'grammar_test', 'standards_practice', 'standards_test', 'writing']
    );
});

test('general and grammar tests hide their underlying standard', () => {
    assert.equal(isHiddenStandardKind(ASSESSMENT_KIND.GENERAL_TEST), true);
    assert.equal(isHiddenStandardKind(ASSESSMENT_KIND.GRAMMAR_TEST), true);
    assert.equal(isHiddenStandardKind(ASSESSMENT_KIND.STANDARDS_TEST), false);
    assert.equal(isHiddenStandardKind(ASSESSMENT_KIND.STANDARDS_PRACTICE), false);
    assert.equal(isHiddenStandardKind(null), false);
});

test('practice and writing are the ungraded kinds', () => {
    assert.equal(isGradedKind(ASSESSMENT_KIND.STANDARDS_PRACTICE), false);
    assert.equal(isGradedKind(ASSESSMENT_KIND.WRITING), false);
    assert.equal(isGradedKind(ASSESSMENT_KIND.STANDARDS_TEST), true);
    assert.equal(isGradedKind(ASSESSMENT_KIND.GENERAL_TEST), true);
    assert.equal(isGradedKind(ASSESSMENT_KIND.GRAMMAR_TEST), true);
});