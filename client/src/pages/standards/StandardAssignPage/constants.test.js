import assert from 'node:assert/strict';
import test from 'node:test';
import {
    createInitialFormData,
    DEFAULT_PRACTICE_CONFIG,
    DEFAULT_ASSESSMENT_CONFIG
} from './constants.js';

// Part A was presentation-only. The form payload's source of truth must keep the
// exact shape the submit path already sends.
test('createInitialFormData keeps the established payload shape', () => {
    const form = createInitialFormData();

    assert.deepEqual(Object.keys(form).sort(), [
        'aiLanguages',
        'assessmentConfig',
        'classId',
        'dueDate',
        'generalTest',
        'gradebookCategory',
        'importedQuestions',
        'instructions',
        'notifyParents',
        'notifyStudents',
        'practiceConfig',
        'preGeneratedQuestionCount',
        'semester',
        'standardId',
        'students',
        'subjectId',
        'title'
    ]);

    assert.equal(form.generalTest, false);
    assert.equal(form.gradebookCategory, '');
    assert.deepEqual(form.aiLanguages, ['en']);
    assert.equal(form.preGeneratedQuestionCount, '10');
    assert.equal(form.notifyParents, true);
    assert.equal(form.notifyStudents, true);
    assert.equal(form.semester, 1);
    assert.deepEqual(form.students, []);
    assert.deepEqual(form.importedQuestions, []);
});

test('createInitialFormData copies nested defaults instead of sharing references', () => {
    const first = createInitialFormData(2);
    const second = createInitialFormData(2);

    assert.equal(first.semester, 2);
    assert.deepEqual(first.practiceConfig.allowedQuestionTypes, DEFAULT_PRACTICE_CONFIG.allowedQuestionTypes);
    assert.deepEqual(first.assessmentConfig, DEFAULT_ASSESSMENT_CONFIG);

    first.practiceConfig.allowedQuestionTypes.push('bogus-type');
    first.practiceConfig.availability.endAt = '2026-01-01';
    assert.equal(second.practiceConfig.allowedQuestionTypes.includes('bogus-type'), false);
    assert.equal(second.practiceConfig.availability.endAt, '');
});

test('semester falls back to 1 when no semester is supplied', () => {
    assert.equal(createInitialFormData().semester, 1);
    assert.equal(createInitialFormData(0).semester, 1);
});