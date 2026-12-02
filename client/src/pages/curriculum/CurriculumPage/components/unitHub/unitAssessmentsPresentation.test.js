import assert from 'node:assert/strict';
import test from 'node:test';

import {
    ASSESSMENT_ROLES,
    groupAssessments,
    linkSourceFor
} from './unitAssessmentsPresentation.js';

test('linkSourceFor maps a standards test to a standard_assignment link', () => {
    assert.equal(linkSourceFor('standards_test'), 'standard_assignment');
    assert.equal(linkSourceFor('gradebook_assessment'), 'gradebook_assessment');
    assert.equal(linkSourceFor('google_form'), 'google_form');
});

test('linkSourceFor returns null for sources with no storable link', () => {
    assert.equal(linkSourceFor('in_app_quiz'), null);
    assert.equal(linkSourceFor('live_lesson'), null);
    assert.equal(linkSourceFor('unknown'), null);
});

test('groupAssessments groups by role in a stable order', () => {
    const groups = groupAssessments([
        { id: 'a', role: 'unit_test', title: 'A' },
        { id: 'b', role: 'pre_check', title: 'B' },
        { id: 'c', role: 'unit_test', title: 'C' }
    ]);

    assert.deepEqual(groups.map((group) => group.role), ['pre_check', 'unit_test']);
    assert.deepEqual(groups[1].rows.map((row) => row.id), ['a', 'c']);
});

test('groupAssessments keeps role-less items in a trailing other bucket', () => {
    const groups = groupAssessments([
        { id: 'live', role: null, title: 'Live' },
        { id: 'quiz', role: 'quick_check', title: 'Quiz' }
    ]);

    assert.deepEqual(groups.map((group) => group.role), ['quick_check', 'other']);
    assert.equal(groups[1].rows[0].id, 'live');
});

test('groupAssessments drops empty groups and preserves order within a bucket', () => {
    const groups = groupAssessments([
        { id: '1', role: 'performance_task' },
        { id: '2', role: 'performance_task' }
    ]);

    assert.equal(groups.length, 1);
    assert.equal(groups[0].role, 'performance_task');
    assert.deepEqual(groups[0].rows.map((row) => row.id), ['1', '2']);
    assert.deepEqual(ASSESSMENT_ROLES, ['pre_check', 'quick_check', 'unit_test', 'performance_task']);
});

test('groupAssessments of no assessments is empty', () => {
    assert.deepEqual(groupAssessments([]), []);
    assert.deepEqual(groupAssessments(), []);
});
