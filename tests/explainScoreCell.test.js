import test from 'node:test';
import assert from 'node:assert/strict';

import { explainScoreCell, scoreCell } from '../services/curriculumLoop/decisions/scoreCell.js';
import { normalizeTeachingStatusSettings } from '../utils/teachingStatusSettings.js';

const STANDARD = 'std-1';
const NOW = '2026-12-17T12:00:00.000Z';
const settings = normalizeTeachingStatusSettings({});

const row = (sourceType, sourceId, date, earned, possible, extra = {}) => ({
    studentId: 's1',
    standardId: STANDARD,
    sourceType,
    sourceId,
    sourceTitle: `${sourceType} ${sourceId}`,
    date,
    earned,
    possible,
    percent: possible > 0 ? (earned / possible) * 100 : 0,
    scoredPoints: possible,
    ...extra
});

test('lists every source with right/total and marks the ones the score used', () => {
    const rows = [
        row('live_lesson', 'L1', '2026-12-10', 6, 15),
        row('google_form', 'F1', '2026-12-12', 20, 25),
        row('google_form', 'F0', '2026-11-01', 25, 25)
    ];
    const { cell, sources } = explainScoreCell(rows, settings, { now: NOW, standardId: STANDARD });

    assert.deepEqual(cell, scoreCell(rows, settings, { now: NOW, standardId: STANDARD }));
    assert.deepEqual(sources.map((source) => source.sourceId), ['F1', 'L1', 'F0']);
    assert.equal(sources[0].counted, true);
    assert.equal(sources[0].correct, 20);
    assert.equal(sources[0].possible, 25);
    assert.equal(sources[0].percent, 80);
    assert.equal(sources[1].counted, true);
    assert.equal(sources[2].counted, false);
    assert.equal(sources[2].reason, 'beyond_sources');
});

test('gives the reason a row was left out', () => {
    const rows = [
        row('google_form', 'P', '2026-12-12', 5, 10, { pending: true }),
        row('google_form', 'PRE', '2026-12-01', 2, 10, { role: 'pre_check' }),
        row('google_form', 'OK', '2026-12-14', 9, 10),
        row('google_form', 'OTHER', '2026-12-14', 9, 10, { standardId: 'std-2' })
    ];
    const { sources } = explainScoreCell(rows, settings, { now: NOW, standardId: STANDARD });
    const byId = new Map(sources.map((source) => [source.sourceId, source]));

    assert.equal(byId.has('OTHER'), false);
    assert.equal(byId.get('P').reason, 'pending');
    assert.equal(byId.get('PRE').reason, 'pre_check');
    assert.equal(byId.get('OK').counted, true);
    assert.equal(byId.get('OK').reason, null);
});

test('rows before a passed re-check are marked as before the reset', () => {
    const rows = [
        row('google_form', 'OLD', '2026-12-01', 1, 10),
        row('google_form', 'NEW', '2026-12-15', 9, 10)
    ];
    const { sources } = explainScoreCell(rows, settings, {
        now: NOW,
        standardId: STANDARD,
        resetAt: '2026-12-10'
    });
    const byId = new Map(sources.map((source) => [source.sourceId, source]));
    assert.equal(byId.get('OLD').reason, 'before_reset');
    assert.equal(byId.get('NEW').counted, true);
});
