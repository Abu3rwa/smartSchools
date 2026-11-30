import assert from 'node:assert/strict';
import test from 'node:test';

import {
    csvImportReducer,
    initialCsvImportState,
    missingDecisionCodes,
    toApiOptions
} from './csvImportState.js';

test('a selected file returns the dialog to the upload step with the CSV text', () => {
    const previewed = {
        ...initialCsvImportState,
        step: 'preview',
        preview: { format: 'pacing' },
        decisions: { 'RL.5.1': 'skip' }
    };
    const next = csvImportReducer(previewed, {
        type: 'FILE_SELECTED',
        fileName: 'week1.csv',
        csvText: 'Date,Lesson'
    });

    assert.equal(next.step, 'upload');
    assert.equal(next.fileName, 'week1.csv');
    assert.equal(next.csvText, 'Date,Lesson');
    assert.equal(next.preview, null);
    assert.deepEqual(next.decisions, {});
});

test('preview loads seed an undecided choice for every unmatched code', () => {
    const next = csvImportReducer(initialCsvImportState, {
        type: 'PREVIEW_LOADED',
        preview: { unmatchedCodes: [{ code: 'RL.5.1' }, { code: 'W.5.2' }] }
    });

    assert.equal(next.step, 'preview');
    assert.equal(next.busy, false);
    assert.deepEqual(next.decisions, { 'RL.5.1': '', 'W.5.2': '' });
    assert.deepEqual(missingDecisionCodes(next), ['RL.5.1', 'W.5.2']);

    const decided = csvImportReducer(next, { type: 'DECISION_SET', code: 'RL.5.1', decision: 'skip' });
    assert.deepEqual(missingDecisionCodes(decided), ['W.5.2']);
});

test('changing options invalidates the preview and returns to upload', () => {
    const previewed = {
        ...initialCsvImportState,
        step: 'preview',
        preview: { format: 'pacing' },
        decisions: { 'RL.5.1': 'custom' }
    };
    const next = csvImportReducer(previewed, { type: 'OPTION_CHANGED', patch: { startWeek: 7 } });

    assert.equal(next.step, 'upload');
    assert.equal(next.preview, null);
    assert.deepEqual(next.decisions, {});
    assert.equal(next.options.startWeek, 7);
});

test('failed preview and apply keep the dialog usable with an error', () => {
    const previewError = csvImportReducer(initialCsvImportState, {
        type: 'PREVIEW_FAILED',
        error: { code: 'CSV_FORMAT_UNSUPPORTED', message: '' }
    });
    assert.equal(previewError.busy, false);
    assert.equal(previewError.error.code, 'CSV_FORMAT_UNSUPPORTED');

    const applying = csvImportReducer({ ...initialCsvImportState, step: 'preview' }, { type: 'APPLY_STARTED' });
    assert.equal(applying.busy, true);
    const failed = csvImportReducer(applying, { type: 'APPLY_FAILED', error: { code: 'VERSION_CONFLICT', message: '' } });
    assert.equal(failed.busy, false);
    assert.equal(failed.error.code, 'VERSION_CONFLICT');
});

test('toApiOptions builds existing and new unit payloads', () => {
    assert.deepEqual(
        toApiOptions({ targetMode: 'existing', unitKey: 'unit-4', startWeek: '5' }),
        { targetUnit: { mode: 'existing', unitKey: 'unit-4' }, startWeek: 5 }
    );
    assert.deepEqual(
        toApiOptions({ targetMode: 'new', newUnitTitle: ' Unit 9 ', startWeek: 1 }),
        { targetUnit: { mode: 'new', title: 'Unit 9' }, startWeek: 1 }
    );
});
