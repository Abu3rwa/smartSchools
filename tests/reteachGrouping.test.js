import assert from 'node:assert/strict';
import test from 'node:test';

import { decide } from '../services/curriculumLoop/decisions/reteachGrouping.js';

test('no assessed students or no failures means no reteach', () => {
    assert.equal(decide({ notYetCount: 0, assessedCount: 0 }), 'none');
    assert.equal(decide({ notYetCount: 0, assessedCount: 10 }), 'none');
});

test('exactly half the class not yet is a whole-class reteach', () => {
    assert.equal(decide({ notYetCount: 5, assessedCount: 10 }), 'whole_class');
    assert.equal(decide({ notYetCount: 50, assessedCount: 100 }), 'whole_class');
});

test('just below half with four students is a small group', () => {
    assert.equal(decide({ notYetCount: 4, assessedCount: 10 }), 'small_group');
});

test('exactly three students not yet is individual', () => {
    assert.equal(decide({ notYetCount: 3, assessedCount: 10 }), 'individual');
    assert.equal(decide({ notYetCount: 1, assessedCount: 10 }), 'individual');
});

test('custom thresholds move the boundary', () => {
    assert.equal(decide({ notYetCount: 6, assessedCount: 10, thresholds: { wholeClassPercent: 70 } }), 'small_group');
    assert.equal(decide({ notYetCount: 2, assessedCount: 10, thresholds: { individualMaxStudents: 1 } }), 'small_group');
});

test('the whole-class share wins before the individual rule', () => {
    // 3 of 3 is 100%: whole class, not individual.
    assert.equal(decide({ notYetCount: 3, assessedCount: 3 }), 'whole_class');
});
