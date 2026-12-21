import test from 'node:test';
import assert from 'node:assert/strict';
import { lessonsBanner, switchCardState } from './switchState.js';

test('the automatic switch is disabled while session billing is off', () => {
    const state = switchCardState({ billingEnabled: false, autoChargeLiveLessons: true, canManageSchool: true });
    assert.equal(state.autoToggleDisabled, true);
    assert.equal(state.autoOn, false);
    assert.equal(state.autoToggleHint, 'Turn on session billing first.');
});

test('the automatic switch follows the setting while billing is on, defaulting to on', () => {
    assert.equal(switchCardState({ billingEnabled: true, canManageSchool: true }).autoOn, true);
    const off = switchCardState({ billingEnabled: true, autoChargeLiveLessons: false, canManageSchool: true });
    assert.equal(off.autoOn, false);
    assert.equal(off.autoToggleDisabled, false);
});

test('teachers see a note when live lessons are not charged automatically', () => {
    const teacher = switchCardState({ billingEnabled: true, autoChargeLiveLessons: false, canManageSchool: false });
    assert.equal(teacher.teacherNote, 'Live lessons are not charged automatically. Log lesson time by hand to charge it.');
    const admin = switchCardState({ billingEnabled: true, autoChargeLiveLessons: false, canManageSchool: true });
    assert.equal(admin.teacherNote, '');
    const on = switchCardState({ billingEnabled: true, autoChargeLiveLessons: true, canManageSchool: false });
    assert.equal(on.teacherNote, '');
});

test('the Lessons banner shows only when billing is on and automatic charging is off', () => {
    assert.match(lessonsBanner({ billingEnabled: true, autoChargeLiveLessons: false }), /Only logged lesson time is charged/);
    assert.equal(lessonsBanner({ billingEnabled: true, autoChargeLiveLessons: true }), '');
    assert.equal(lessonsBanner({ billingEnabled: false, autoChargeLiveLessons: false }), '');
    assert.equal(lessonsBanner(null), '');
});
