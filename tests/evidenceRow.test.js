import assert from 'node:assert/strict';
import test from 'node:test';

import {
    computePercent,
    createEvidenceRow,
    resolveEvidencePurpose
} from '../services/curriculumLoop/evidence/evidenceRow.js';

const base = (overrides = {}) => ({
    studentId: 'stu-1',
    standardId: 'std-1',
    sourceType: 'standards_test',
    sourceId: 'sa-1',
    sourceTitle: 'Fractions test',
    date: '2026-11-10T00:00:00.000Z',
    earned: 7,
    possible: 10,
    precision: 'question',
    ...overrides
});

test('computes percent from earned and possible', () => {
    const row = createEvidenceRow(base());
    assert.equal(row.percent, 70);
    assert.equal(row.earned, 7);
    assert.equal(row.possible, 10);
});

test('clamps and rounds percent to two decimals', () => {
    assert.equal(computePercent(1, 3), 33.33);
    assert.equal(computePercent(12, 10), 100);
    assert.equal(computePercent(-1, 10), 0);
    assert.equal(computePercent(5, 0), null);
    assert.equal(computePercent(null, 10), null);
});

test('an explicit percent wins over the computed one', () => {
    const row = createEvidenceRow(base({ percent: 55, earned: 7, possible: 10 }));
    assert.equal(row.percent, 55);
});

test('role defaults to null and questions default to an empty list', () => {
    const row = createEvidenceRow(base());
    assert.equal(row.role, null);
    assert.deepEqual(row.questions, []);
    assert.equal(row.scale4, null);
    assert.ok(row.date instanceof Date);
});

test('accepts a precision of whole_assessment and normalises questions', () => {
    const row = createEvidenceRow(base({
        precision: 'whole_assessment',
        role: 'unit_test',
        questions: [{ questionKey: 'Q1', isCorrect: 1, chosenOption: null }]
    }));
    assert.equal(row.precision, 'whole_assessment');
    assert.equal(row.role, 'unit_test');
    assert.deepEqual(row.questions, [{ questionKey: 'Q1', isCorrect: true, chosenOption: null }]);
});

test('keeps a supplied correctAnswer and per-question earned/possible', () => {
    const row = createEvidenceRow(base({
        questions: [{
            questionKey: 'Q1',
            isCorrect: false,
            chosenOption: 'A',
            correctAnswer: 'B',
            earned: 0,
            possible: 2
        }]
    }));
    assert.deepEqual(row.questions, [{
        questionKey: 'Q1',
        isCorrect: false,
        chosenOption: 'A',
        correctAnswer: 'B',
        earned: 0,
        possible: 2
    }]);
});

test('keeps optional question display metadata only when a source supplies it', () => {    const row = createEvidenceRow(base({
        questions: [{
            questionKey: 'Q4',
            isCorrect: false,
            chosenOption: 'tried',
            questionText: 'My brother {{b1}} (try) his best.',
            questionType: 'fill_in_blank',
            questionNumber: 4,
            options: [{ label: 'A', text: 'try' }, { label: '', text: ' ' }],
            blanks: [{ id: 'b1' }, { id: '' }]
        }]
    }));
    assert.deepEqual(row.questions, [{
        questionKey: 'Q4',
        isCorrect: false,
        chosenOption: 'tried',
        questionText: 'My brother {{b1}} (try) his best.',
        questionType: 'fill_in_blank',
        questionNumber: 4,
        options: [{ label: 'A', text: 'try' }],
        blanks: ['b1']
    }]);

    const bare = createEvidenceRow(base({
        questions: [{ questionKey: 'Q1', isCorrect: true, chosenOption: null, options: [], blanks: [] }]
    }));
    assert.deepEqual(bare.questions, [{ questionKey: 'Q1', isCorrect: true, chosenOption: null }]);
});

test('rejects a row with no student, standard, source id, date, or precision', () => {
    assert.throws(() => createEvidenceRow(base({ studentId: '' })), /student/);
    assert.throws(() => createEvidenceRow(base({ standardId: '' })), /standard/);
    assert.throws(() => createEvidenceRow(base({ sourceId: '' })), /source id/);
    assert.throws(() => createEvidenceRow(base({ date: 'not-a-date' })), /valid date/);
    assert.throws(() => createEvidenceRow(base({ precision: 'guess' })), /precision/);
});

test('rejects an unknown source type and role, and an out-of-range scale4', () => {
    assert.throws(() => createEvidenceRow(base({ sourceType: 'worksheet' })), /source type/);
    assert.throws(() => createEvidenceRow(base({ role: 'semester_exam' })), /role/);
    assert.throws(() => createEvidenceRow(base({ scale4: 5 })), /scale4/);
});

test('rejects a row with no derivable percent', () => {
    assert.throws(() => createEvidenceRow(base({ earned: null, possible: 0 })), /percent/);
});

test('purpose defaults by source: standards tests are summative', () => {
    const row = createEvidenceRow(base({ sourceType: 'standards_test' }));
    assert.equal(row.purpose, 'summative');
});

test('purpose defaults by source: google forms are formative', () => {
    const row = createEvidenceRow(base({ sourceType: 'google_form' }));
    assert.equal(row.purpose, 'formative');
});

test('gradebook purpose follows the grade type/category', () => {
    const summative = createEvidenceRow(base({ sourceType: 'gradebook_assessment', gradeType: 'monthly_test' }));
    assert.equal(summative.purpose, 'summative');

    const formative = createEvidenceRow(base({ sourceType: 'gradebook_assessment', category: 'classwork' }));
    assert.equal(formative.purpose, 'formative');

    const unclassified = createEvidenceRow(base({ sourceType: 'gradebook_assessment' }));
    assert.equal(unclassified.purpose, 'unclassified');
});

test('a linked unit role overrides the source purpose', () => {
    const row = createEvidenceRow(base({ sourceType: 'gradebook_assessment', category: 'classwork', role: 'unit_test' }));
    assert.equal(row.purpose, 'summative');

    const quickCheck = createEvidenceRow(base({ sourceType: 'standards_test', role: 'quick_check' }));
    assert.equal(quickCheck.purpose, 'formative');
});

test('resolveEvidencePurpose covers every rule', () => {
    assert.equal(resolveEvidencePurpose({ role: 'pre_check' }), 'formative');
    assert.equal(resolveEvidencePurpose({ role: 'performance_task', sourceType: 'gradebook_assessment', category: 'quiz' }), 'summative');
    assert.equal(resolveEvidencePurpose({ sourceType: 'standards_test' }), 'summative');
    assert.equal(resolveEvidencePurpose({ sourceType: 'google_form' }), 'formative');
    assert.equal(resolveEvidencePurpose({ sourceType: 'gradebook_assessment', gradeType: 'final_exam' }), 'summative');
    assert.equal(resolveEvidencePurpose({ sourceType: 'gradebook_assessment', category: 'homework' }), 'formative');
    assert.equal(resolveEvidencePurpose({}), 'unclassified');
});

test('rejects an unknown purpose', () => {
    assert.throws(() => createEvidenceRow(base({ purpose: 'diagnostic' })), /purpose/);
});

test('scoredPoints defaults to 1 and rejects non-positive values', () => {
    assert.equal(createEvidenceRow(base()).scoredPoints, 1);
    assert.equal(createEvidenceRow(base({ scoredPoints: 8 })).scoredPoints, 8);
    assert.throws(() => createEvidenceRow(base({ scoredPoints: 0 })), /scoredPoints/);
});

test('occasionDate is the UTC calendar day of the evidence date', () => {
    assert.equal(createEvidenceRow(base({ date: '2026-11-10T23:30:00.000Z' })).occasionDate, '2026-11-10');
});
