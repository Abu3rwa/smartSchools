import test from 'node:test';
import assert from 'node:assert/strict';

import {
    normalizeAssessmentPolicy,
    normalizePolicyHistory,
    DEFAULT_ACADEMIC_EXCELLENCE_ASSESSMENT_POLICY
} from '../utils/academicExcellenceSettings.js';

test('an empty policy falls back to the research defaults', () => {
    assert.deepEqual(normalizeAssessmentPolicy({}), DEFAULT_ACADEMIC_EXCELLENCE_ASSESSMENT_POLICY);
});

test('the level count is clamped to 3–5', () => {
    assert.equal(normalizeAssessmentPolicy({ levelCount: 2 }).levelCount, 3);
    assert.equal(normalizeAssessmentPolicy({ levelCount: 9 }).levelCount, 5);
    assert.equal(normalizeAssessmentPolicy({ levelCount: 4 }).levelCount, 4);
});

test('the meets cut is clamped to 70–90', () => {
    assert.equal(normalizeAssessmentPolicy({ meetsPercent: 50 }).meetsPercent, 70);
    assert.equal(normalizeAssessmentPolicy({ meetsPercent: 100 }).meetsPercent, 90);
});

test('the developing cut is forced below the meets cut', () => {
    const policy = normalizeAssessmentPolicy({ meetsPercent: 80, developingPercent: 80 });
    assert.ok(policy.developingPercent < policy.meetsPercent);
});

test('sufficiency points and occasions stay in their safe ranges', () => {
    const low = normalizeAssessmentPolicy({ sufficiency: { instructionalMinPoints: 0, reportedMinPoints: 1, reportedMinOccasions: 0 } });
    assert.equal(low.sufficiency.instructionalMinPoints, 1);
    assert.equal(low.sufficiency.reportedMinPoints, 4);
    assert.equal(low.sufficiency.reportedMinOccasions, 1);

    const high = normalizeAssessmentPolicy({ sufficiency: { instructionalMinPoints: 99, reportedMinPoints: 99, reportedMinOccasions: 99 } });
    assert.equal(high.sufficiency.instructionalMinPoints, 6);
    assert.equal(high.sufficiency.reportedMinPoints, 20);
    assert.equal(high.sufficiency.reportedMinOccasions, 4);
});

test('aggregation and reassessment scoring only accept known values', () => {
    assert.equal(normalizeAssessmentPolicy({ aggregation: 'mean' }).aggregation, 'latest');
    assert.equal(normalizeAssessmentPolicy({ aggregation: 'median_last_3' }).aggregation, 'median_last_3');
    assert.equal(normalizeAssessmentPolicy({ reassessment: { scoring: 'best' } }).reassessment.scoring, 'latest');
    assert.equal(normalizeAssessmentPolicy({ reassessment: { scoring: 'highest_of_last_two' } }).reassessment.scoring, 'highest_of_last_two');
});

test('a reassessment cap of 0 means unlimited and stays 0', () => {
    assert.equal(normalizeAssessmentPolicy({ reassessment: { maxPerStandard: 0 } }).reassessment.maxPerStandard, 0);
    assert.equal(normalizeAssessmentPolicy({ reassessment: { maxPerStandard: 99 } }).reassessment.maxPerStandard, 10);
});

test('the decaying weight is clamped to 0.5–0.8', () => {
    assert.equal(normalizeAssessmentPolicy({ latestWeight: 0.2 }).latestWeight, 0.5);
    assert.equal(normalizeAssessmentPolicy({ latestWeight: 0.95 }).latestWeight, 0.8);
});

test('policy history keeps only non-empty entries and the last 50', () => {
    const long = Array.from({ length: 60 }, (_, index) => ({
        at: new Date(2026, 0, index + 1),
        by: 'user-1',
        changes: [{ path: 'levelCount', from: 4, to: 4 + (index % 2) }]
    }));
    const withEmpty = [...long, { at: new Date(), by: 'user-2', changes: [] }, { bad: true }];

    const history = normalizePolicyHistory(withEmpty);

    assert.equal(history.length, 50);
    assert.ok(history.every((entry) => entry.changes.length > 0));
    assert.equal(history[0].changes[0].path, 'levelCount');
});
