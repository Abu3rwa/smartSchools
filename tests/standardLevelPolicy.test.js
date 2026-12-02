import assert from 'node:assert/strict';
import test from 'node:test';

import {
    currentStatusFor,
    levelForPercent,
    reportedLevelFor
} from '../services/curriculumLoop/decisions/standardLevelPolicy.js';

const row = (overrides = {}) => ({
    standardId: 'std-1',
    percent: 80,
    scale4: null,
    date: '2026-11-01T00:00:00.000Z',
    occasionDate: '2026-11-01',
    sourceTitle: 'Quiz',
    precision: 'question',
    purpose: 'summative',
    scoredPoints: 4,
    ...overrides
});

const standard = (overrides = {}) => ({ id: 'std-1', masteryThreshold: 80, ...overrides });

// ── currentStatusFor ────────────────────────────────────────────────────────

test('no rows is no_evidence', () => {
    assert.deepEqual(
        currentStatusFor({ evidenceRows: [], standard: standard() }),
        { status: 'no_evidence', basis: null, scoredPoints: 0, occasions: 0, evidenceCount: 0 }
    );
});

test('the latest row decides the current status', () => {
    const result = currentStatusFor({
        evidenceRows: [
            row({ percent: 90, date: '2026-11-01T00:00:00.000Z', occasionDate: '2026-11-01' }),
            row({ percent: 40, date: '2026-11-05T00:00:00.000Z', occasionDate: '2026-11-05' })
        ],
        standard: standard()
    });
    assert.equal(result.status, 'not_yet');
    assert.equal(result.evidenceCount, 2);
    assert.equal(result.basis.percent, 40);
});

test('exactly the threshold counts as met', () => {
    const result = currentStatusFor({ evidenceRows: [row({ percent: 80 })], standard: standard() });
    assert.equal(result.status, 'met');
});

test('a 3 on the 0–4 scale is met even below the percent threshold', () => {
    const result = currentStatusFor({ evidenceRows: [row({ percent: 20, scale4: 3 })], standard: standard() });
    assert.equal(result.status, 'met');
});

test('below both bars is not_yet once points are sufficient', () => {
    const result = currentStatusFor({
        evidenceRows: [row({ percent: 79, scale4: 2.9, scoredPoints: 3 })],
        standard: standard()
    });
    assert.equal(result.status, 'not_yet');
});

test('the threshold defaults to 80 when the standard has none', () => {
    assert.equal(currentStatusFor({ evidenceRows: [row({ percent: 80 })], standard: { id: 'std-1' } }).status, 'met');
    assert.equal(currentStatusFor({ evidenceRows: [row({ percent: 79 })], standard: { id: 'std-1' } }).status, 'not_yet');
});

test('rows for another standard are ignored', () => {
    const result = currentStatusFor({
        evidenceRows: [row({ standardId: 'std-2', percent: 100 })],
        standard: standard()
    });
    assert.equal(result.status, 'no_evidence');
});

test('insufficient evidence when total scored points are below the instructional bar', () => {
    const result = currentStatusFor({
        evidenceRows: [row({ percent: 90, scoredPoints: 1 }), row({ percent: 90, scoredPoints: 1, occasionDate: '2026-11-02' })],
        standard: standard()
    });
    assert.equal(result.status, 'insufficient');
    assert.equal(result.scoredPoints, 2);
    assert.equal(result.occasions, 2);
    assert.equal(result.latestMet, true);
});

test('the instructional bar is configurable and defaults to 3', () => {
    assert.equal(
        currentStatusFor({ evidenceRows: [row({ scoredPoints: 2 })], standard: standard() }).status,
        'insufficient'
    );
    assert.equal(
        currentStatusFor({
            evidenceRows: [row({ scoredPoints: 2 })],
            standard: standard(),
            policy: { sufficiency: { instructionalMinPoints: 2 } }
        }).status,
        'met'
    );
});

test('formative-only evidence still drives the current status', () => {
    const result = currentStatusFor({
        evidenceRows: [row({ purpose: 'formative', percent: 85 })],
        standard: standard()
    });
    assert.equal(result.status, 'met');
});

// ── levelForPercent ─────────────────────────────────────────────────────────

test('levelForPercent uses the research cuts on the default 4-level scale', () => {
    const policy = { levelCount: 4, meetsPercent: 80, developingPercent: 50 };
    assert.equal(levelForPercent(49.9, { policy }), 1);
    assert.equal(levelForPercent(50, { policy }), 2);
    assert.equal(levelForPercent(79.6, { policy }), 2);
    assert.equal(levelForPercent(80, { policy }), 3);
    assert.equal(levelForPercent(95, { policy }), 3);
});

test('the top level needs rubric level 4, not just a high percent', () => {
    const policy = { levelCount: 4 };
    assert.equal(levelForPercent(95, { policy, scale4: 3 }), 3);
    assert.equal(levelForPercent(95, { policy, scale4: 4 }), 4);
});

test('a 3-level scale has no Exceeds and anchors Meets at 3', () => {
    const policy = { levelCount: 3 };
    assert.equal(levelForPercent(40, { policy }), 1);
    assert.equal(levelForPercent(70, { policy }), 2);
    assert.equal(levelForPercent(90, { policy }), 3);
    assert.equal(levelForPercent(90, { policy, scale4: 4 }), 3);
});

test('a 5-level scale anchors Meets at 4 and splits the developing band', () => {
    const policy = { levelCount: 5 };
    assert.equal(levelForPercent(40, { policy }), 1);
    assert.equal(levelForPercent(55, { policy }), 2);
    assert.equal(levelForPercent(70, { policy }), 3);
    assert.equal(levelForPercent(85, { policy }), 4);
    assert.equal(levelForPercent(85, { policy, scale4: 4 }), 5);
});

// ── reportedLevelFor ────────────────────────────────────────────────────────

test('no summative evidence yields a null reported level', () => {
    assert.deepEqual(
        reportedLevelFor({ evidenceRows: [], standard: standard() }),
        { level: null, provisional: false, needsConfirmation: false, scoredPoints: 0, occasions: 0, basis: null }
    );
});

test('formative evidence never feeds the reported level', () => {
    const result = reportedLevelFor({
        evidenceRows: [row({ purpose: 'formative', percent: 95 })],
        standard: standard()
    });
    assert.equal(result.level, null);
});

test('a teaching-only row counts in the current status but not the reported level', () => {
    const teachingOnly = row({ purpose: 'formative', teachingOnly: true, percent: 90, scoredPoints: 4 });
    assert.equal(currentStatusFor({ evidenceRows: [teachingOnly], standard: standard() }).status, 'met');
    assert.equal(reportedLevelFor({ evidenceRows: [teachingOnly], standard: standard() }).level, null);
});

test('the teaching-only flag alone bars a summative-looking row from the reported level', () => {
    const result = reportedLevelFor({
        evidenceRows: [row({ purpose: 'summative', teachingOnly: true, percent: 90, scoredPoints: 4 })],
        standard: standard()
    });
    assert.equal(result.level, null);
    assert.equal(result.scoredPoints, 0);
});

test('a single summative occasion is provisional and never reported as final', () => {
    const result = reportedLevelFor({ evidenceRows: [row({ percent: 85, scoredPoints: 4 })], standard: standard() });
    assert.equal(result.level, 3);
    assert.equal(result.provisional, true);
    assert.equal(result.occasions, 1);
});

test('6 points across 2 occasions clears the reported sufficiency bar', () => {
    const result = reportedLevelFor({
        evidenceRows: [
            row({ percent: 85, scoredPoints: 3, occasionDate: '2026-11-01', date: '2026-11-01T00:00:00.000Z' }),
            row({ percent: 85, scoredPoints: 3, occasionDate: '2026-11-08', date: '2026-11-08T00:00:00.000Z' })
        ],
        standard: standard()
    });
    assert.equal(result.level, 3);
    assert.equal(result.provisional, false);
    assert.equal(result.occasions, 2);
    assert.equal(result.scoredPoints, 6);
});

test('5 points over 2 occasions stays provisional', () => {
    const result = reportedLevelFor({
        evidenceRows: [
            row({ percent: 85, scoredPoints: 3, occasionDate: '2026-11-01', date: '2026-11-01T00:00:00.000Z' }),
            row({ percent: 85, scoredPoints: 2, occasionDate: '2026-11-08', date: '2026-11-08T00:00:00.000Z' })
        ],
        standard: standard()
    });
    assert.equal(result.provisional, true);
});

test('the latest summative occasion decides by default', () => {
    const result = reportedLevelFor({
        evidenceRows: [
            row({ percent: 85, scoredPoints: 4, occasionDate: '2026-11-01', date: '2026-11-01T00:00:00.000Z' }),
            row({ percent: 45, scoredPoints: 4, occasionDate: '2026-11-08', date: '2026-11-08T00:00:00.000Z' })
        ],
        standard: standard()
    });
    assert.equal(result.level, 1);
});

test('a 2-level jump from the previous occasion needs confirmation', () => {
    const result = reportedLevelFor({
        evidenceRows: [
            row({ percent: 85, scoredPoints: 3, occasionDate: '2026-11-01', date: '2026-11-01T00:00:00.000Z' }),
            row({ percent: 40, scoredPoints: 3, occasionDate: '2026-11-08', date: '2026-11-08T00:00:00.000Z' })
        ],
        standard: standard()
    });
    assert.equal(result.level, 1);
    assert.equal(result.needsConfirmation, true);
});

test('a one-level change does not need confirmation', () => {
    const result = reportedLevelFor({
        evidenceRows: [
            row({ percent: 70, scoredPoints: 3, occasionDate: '2026-11-01', date: '2026-11-01T00:00:00.000Z' }),
            row({ percent: 85, scoredPoints: 3, occasionDate: '2026-11-08', date: '2026-11-08T00:00:00.000Z' })
        ],
        standard: standard()
    });
    assert.equal(result.needsConfirmation, false);
});

test('decaying average weighs the latest occasion', () => {
    const result = reportedLevelFor({
        evidenceRows: [
            row({ percent: 40, scoredPoints: 3, occasionDate: '2026-11-01', date: '2026-11-01T00:00:00.000Z' }),
            row({ percent: 90, scoredPoints: 3, occasionDate: '2026-11-08', date: '2026-11-08T00:00:00.000Z' })
        ],
        standard: standard(),
        policy: { aggregation: 'decaying_average', latestWeight: 0.8 }
    });
    // 0.4*0.2 + 0.9*0.8 = 0.80 → Meets
    assert.equal(result.basis.percent, 80);
    assert.equal(result.level, 3);
});

test('median of the last three occasions ignores one bad day', () => {
    const result = reportedLevelFor({
        evidenceRows: [
            row({ percent: 85, scoredPoints: 3, occasionDate: '2026-11-01', date: '2026-11-01T00:00:00.000Z' }),
            row({ percent: 40, scoredPoints: 3, occasionDate: '2026-11-05', date: '2026-11-05T00:00:00.000Z' }),
            row({ percent: 88, scoredPoints: 3, occasionDate: '2026-11-08', date: '2026-11-08T00:00:00.000Z' })
        ],
        standard: standard(),
        policy: { aggregation: 'median_last_3' }
    });
    assert.equal(result.basis.percent, 85);
    assert.equal(result.level, 3);
});

test('rows for another standard are ignored by the reported level', () => {
    const result = reportedLevelFor({
        evidenceRows: [row({ standardId: 'std-2', percent: 100 })],
        standard: standard()
    });
    assert.equal(result.level, null);
});

test('highest_of_last_two reassessment scoring takes the better recent attempt', () => {
    const result = reportedLevelFor({
        evidenceRows: [
            row({ percent: 85, scoredPoints: 3, occasionDate: '2026-11-01', date: '2026-11-01T00:00:00.000Z' }),
            row({ percent: 45, scoredPoints: 3, occasionDate: '2026-11-08', date: '2026-11-08T00:00:00.000Z' })
        ],
        standard: standard(),
        policy: { aggregation: 'latest', reassessment: { scoring: 'highest_of_last_two' } }
    });
    assert.equal(result.basis.percent, 85);
    assert.equal(result.level, 3);
});
