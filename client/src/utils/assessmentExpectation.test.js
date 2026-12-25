import assert from 'node:assert/strict';
import test from 'node:test';
import { buildAssessmentExpectation } from './assessmentExpectation.js';

const t = (key, params) => (params ? `${key}:${JSON.stringify(params)}` : key);

test('graded kinds state the grade, count, limit, results and due date', () => {
    const parts = buildAssessmentExpectation(
        {
            assessmentKind: 'standards_test',
            dueDate: '2026-12-01T10:00:00.000Z',
            practiceConfig: { questionLimit: 10, timeLimitSeconds: 600 },
            assessmentConfig: { resultsVisibility: 'immediate' }
        },
        t,
        'en-GB'
    );

    assert.equal(parts[0], 'assessmentExpectation.graded');
    assert.equal(parts[1], 'assessmentExpectation.questions:{"value":10}');
    assert.equal(parts[2], 'assessmentExpectation.timeLimit:{"value":10}');
    assert.ok(parts.includes('assessmentExpectation.resultsImmediate'));
    assert.ok(parts.some((part) => part.startsWith('assessmentExpectation.due:')));
});

test('practice kind is described as not graded', () => {
    const parts = buildAssessmentExpectation(
        { assessmentKind: 'standards_practice', practiceConfig: {} },
        t
    );
    assert.equal(parts[0], 'assessmentExpectation.notGraded');
});

test('manual release replaces the immediate-results copy', () => {
    const parts = buildAssessmentExpectation(
        { assessmentKind: 'general_test', assessmentConfig: { resultsVisibility: 'manual_release' } },
        t
    );
    assert.ok(parts.includes('assessmentExpectation.resultsManual'));
    assert.equal(parts.includes('assessmentExpectation.resultsImmediate'), false);
});

test('a missing due date never renders a 1970 date', () => {
    const parts = buildAssessmentExpectation(
        { assessmentKind: 'general_test', dueDate: null, practiceConfig: { availability: { endAt: null } } },
        t
    );
    assert.equal(parts.some((part) => part.startsWith('assessmentExpectation.due')), false);
    assert.equal(parts.some((part) => part.startsWith('assessmentExpectation.closes')), false);
});

test('the practice feed reports one timestamp as due and closes, so it is not repeated', () => {
    const stamp = '2026-12-01T10:00:00.000Z';
    const parts = buildAssessmentExpectation(
        {
            assessmentKind: 'standards_test',
            dueDate: stamp,
            closesAt: stamp,
            practiceConfig: { availability: { endAt: stamp } }
        },
        t
    );
    assert.equal(parts.filter((part) => part.startsWith('assessmentExpectation.due')).length, 1);
    assert.equal(parts.some((part) => part.startsWith('assessmentExpectation.closes')), false);
});

test('a distinct close time is shown after the due date', () => {
    const parts = buildAssessmentExpectation(
        {
            assessmentKind: 'standards_test',
            dueDate: '2026-12-01T10:00:00.000Z',
            closesAt: '2026-12-05T10:00:00.000Z',
            practiceConfig: {}
        },
        t
    );
    assert.ok(parts.some((part) => part.startsWith('assessmentExpectation.due')));
    assert.ok(parts.some((part) => part.startsWith('assessmentExpectation.closes')));
});

test('a practice tells the number of questions it will really ask', () => {
    const t = (key, params) => (params ? `${key}:${Object.values(params)}` : key);
    const assignment = { practiceConfig: { questionLimit: 10 }, practiceProgress: { questionCount: 4 } };
    assert.deepEqual(buildAssessmentExpectation(assignment, t), ['assessmentExpectation.questions:4']);
});
