import assert from 'node:assert/strict';
import test from 'node:test';

import {
    csvImportReducer,
    initialCsvImportState,
    missingStandardDecisions,
    toApiOptions,
    toStandardDecisionsPayload
} from './csvImportState.js';

test('a selected file returns the dialog to the upload step with the CSV text', () => {
    const previewed = {
        ...initialCsvImportState,
        step: 'preview',
        preview: { format: 'pacing' },
        decisions: { 'RL.5.1': { action: 'skip', code: '' } }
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

test('preview loads default new standards to create and leave clashes undecided', () => {
    const next = csvImportReducer(initialCsvImportState, {
        type: 'PREVIEW_LOADED',
        preview: {
            standards: {
                entries: [
                    { key: 'RL.5.1', code: 'RL.5.1', status: 'new', suggestedCode: 'RL.5.1' },
                    { key: 'W.5.2', code: 'W.5.2', status: 'matched' },
                    { key: 'RI.5.3', code: 'RI.5.3', status: 'clash', reason: 'description_differs' }
                ]
            }
        }
    });

    assert.equal(next.step, 'preview');
    assert.equal(next.busy, false);
    assert.deepEqual(next.decisions, {
        'RL.5.1': { action: 'create', code: 'RL.5.1' },
        'RI.5.3': { action: '', code: 'RI.5.3' }
    });
    assert.deepEqual(missingStandardDecisions(next), ['RI.5.3']);

    const decided = csvImportReducer(next, { type: 'STANDARD_DECISION_SET', key: 'RI.5.3', action: 'use_existing' });
    assert.deepEqual(missingStandardDecisions(decided), []);
    assert.equal(decided.decisions['RI.5.3'].action, 'use_existing');
    assert.equal(decided.decisions['RI.5.3'].code, 'RI.5.3');
});

test('a clash is resolved by skipping, keeping both, or picking an existing standard', () => {
    const preview = {
        ...initialCsvImportState,
        step: 'preview',
        preview: {
            standards: {
                entries: [{ key: 'RI.5.3', code: 'RI.5.3', status: 'clash', reason: 'different_scope' }]
            }
        },
        decisions: { 'RI.5.3': { action: '', code: 'RI.5.3' } }
    };

    for (const action of ['skip', 'keep_both', 'use_existing']) {
        const next = csvImportReducer(preview, { type: 'STANDARD_DECISION_SET', key: 'RI.5.3', action });
        assert.equal(next.decisions['RI.5.3'].action, action);
        assert.deepEqual(missingStandardDecisions(next), []);
    }
});

test('a code can be edited inline on a new standard', () => {
    const previewed = {
        ...initialCsvImportState,
        step: 'preview',
        preview: {
            standards: { entries: [{ key: 'ELA-G5-U1-1', code: 'ELA-G5-U1-1', status: 'new' }] }
        },
        decisions: { 'ELA-G5-U1-1': { action: 'create', code: 'ELA-G5-U1-1' } }
    };
    const next = csvImportReducer(previewed, { type: 'STANDARD_CODE_SET', key: 'ELA-G5-U1-1', code: 'ELA.5.RL.2' });

    assert.deepEqual(next.decisions['ELA-G5-U1-1'], { action: 'create', code: 'ELA.5.RL.2' });
    assert.deepEqual(toStandardDecisionsPayload(next.decisions), {
        'ELA-G5-U1-1': { action: 'create', code: 'ELA.5.RL.2' }
    });
});

test('the apply payload drops empty choices and never sends a code with skip', () => {
    assert.deepEqual(
        toStandardDecisionsPayload({
            'RL.5.1': { action: 'create', code: 'RL.5.1' },
            'W.5.2': { action: 'skip', code: 'W.5.2' },
            'RI.5.3': { action: '', code: 'RI.5.3' }
        }),
        {
            'RL.5.1': { action: 'create', code: 'RL.5.1' },
            'W.5.2': { action: 'skip' }
        }
    );
});

test('changing options invalidates the preview and returns to upload', () => {
    const previewed = {
        ...initialCsvImportState,
        step: 'preview',
        preview: { format: 'pacing' },
        decisions: { 'RL.5.1': { action: 'create', code: 'RL.5.1' } }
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
