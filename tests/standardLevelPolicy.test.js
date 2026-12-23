import assert from 'node:assert/strict';
import test from 'node:test';

import {
    countsForReport,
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

test('below both bars is not_yet', () => {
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

test('one scored answer is enough for a current status', () => {
    const result = currentStatusFor({
        evidenceRows: [row({ percent: 90, scoredPoints: 1 }), row({ percent: 90, scoredPoints: 1, occasionDate: '2026-11-02' })],
        standard: standard()
    });
    assert.equal(result.status, 'met');
    assert.equal(result.scoredPoints, 2);
    assert.equal(result.occasions, 2);
    assert.equal(result.latestMet, true);
});

test('a low score on thin evidence is not_yet, never hidden as insufficient', () => {
    assert.equal(
        currentStatusFor({ evidenceRows: [row({ percent: 0, scoredPoints: 2 })], standard: standard() }).status,
        'not_yet'
    );
    assert.equal(
        currentStatusFor({ evidenceRows: [row({ percent: 30, scoredPoints: 1 })], standard: standard() }).status,
        'not_yet'
    );
});

test('saved sufficiency numbers no longer change the current status', () => {
    const result = currentStatusFor({
        evidenceRows: [row({ percent: 90, scoredPoints: 1 })],
        standard: standard(),
        policy: { sufficiency: { instructionalMinPoints: 6 } }
    });
    assert.equal(result.status, 'met');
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

test('one summative assessment sets a firm reported level', () => {
    const result = reportedLevelFor({ evidenceRows: [row({ percent: 85, scoredPoints: 4 })], standard: standard() });
    assert.equal(result.level, 3);
    assert.equal(result.provisional, false);
    assert.equal(result.occasions, 1);
});

test('one gradebook mark on one day is a firm reported level', () => {
    const result = reportedLevelFor({ evidenceRows: [row({ percent: 90, scoredPoints: 1 })], standard: standard() });
    assert.equal(result.level, 3);
    assert.equal(result.provisional, false);
});

test('two occasions are reported with their combined points', () => {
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

test('saved sufficiency numbers no longer make a reported level provisional', () => {
    const result = reportedLevelFor({
        evidenceRows: [row({ percent: 85, scoredPoints: 2 })],
        standard: standard(),
        policy: { sufficiency: { reportedMinPoints: 20, reportedMinOccasions: 4 } }
    });
    assert.equal(result.provisional, false);
});

// ── teacher quick score (0–4) in the reported level ─────────────────────────

const quickScore = (score, overrides = {}) => row({
    sourceType: 'teacher_check',
    percent: score * 25,
    scale4: score,
    scoredPoints: 3,
    precision: 'whole_assessment',
    ...overrides
});

test('a quick score of 3 is Meets in both views on the default scale', () => {
    assert.equal(currentStatusFor({ evidenceRows: [quickScore(3)], standard: standard() }).status, 'met');
    assert.equal(reportedLevelFor({ evidenceRows: [quickScore(3)], standard: standard() }).level, 3);
});

test('quick scores map 0–1 Beginning, 2 Developing, 3 Meets, 4 top on a 4-level scale', () => {
    const levelOf = (score) => reportedLevelFor({ evidenceRows: [quickScore(score)], standard: standard() }).level;
    assert.deepEqual([0, 1, 2, 3, 4].map(levelOf), [1, 1, 2, 3, 4]);
});

test('quick scores follow the school cuts on 3- and 5-level scales', () => {
    const levelOf = (score, policy) => reportedLevelFor({ evidenceRows: [quickScore(score)], standard: standard(), policy }).level;
    const three = { levelCount: 3, meetsPercent: 90, developingPercent: 60 };
    assert.deepEqual([1, 2, 3, 4].map((score) => levelOf(score, three)), [1, 2, 3, 3]);
    const five = { levelCount: 5, meetsPercent: 75, developingPercent: 40 };
    assert.deepEqual([1, 2, 3, 4].map((score) => levelOf(score, five)), [1, 2, 4, 5]);
});

test('only teacher quick scores are placed on the level cuts', () => {
    const quiz = row({ percent: 75, scale4: 3 });
    assert.equal(reportedLevelFor({ evidenceRows: [quiz], standard: standard() }).level, 2);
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

test('a standards test is judged by its percent, not its percent-on-a-0–4 value', () => {
    const test75 = row({ sourceType: 'standards_test', percent: 75, scale4: 3 });
    assert.equal(currentStatusFor({ evidenceRows: [test75], standard: standard() }).status, 'not_yet');
    assert.equal(reportedLevelFor({ evidenceRows: [test75], standard: standard() }).level, 2);
    const test82 = row({ sourceType: 'standards_test', percent: 82, scale4: 3.28 });
    assert.equal(currentStatusFor({ evidenceRows: [test82], standard: standard() }).status, 'met');
    assert.equal(reportedLevelFor({ evidenceRows: [test82], standard: standard() }).level, 3);
});

// ── what the reported level shows the teacher ───────────────────────────────

const answers = (correct, total) => Array.from({ length: total }, (_, index) => ({ isCorrect: index < correct }));
const day = (date, overrides = {}) => row({
    date: `${date}T08:00:00.000Z`, occasionDate: date, sourceId: date, sourceTitle: `Quiz ${date}`, ...overrides
});

test('79.6 % stays level 2 and 80 % and 99 % both read level 3 with their own percent', () => {
    const report = (percent) => reportedLevelFor({ evidenceRows: [row({ percent })], standard: standard() });
    assert.deepEqual([report(79.6).level, report(79.6).basis.percent], [2, 79.6]);
    assert.deepEqual([report(80).level, report(80).basis.percent], [3, 80]);
    assert.deepEqual([report(99).level, report(99).basis.percent], [3, 99]);
    // Cut, not rounded, so a level 2 can never carry an 80.
    assert.equal(report(79.996).basis.percent, 79.99);
});

test('the counts and work come from the report rows, not from later practice', () => {
    const { basis } = reportedLevelFor({
        evidenceRows: [
            day('2026-11-01', { percent: 75, questions: answers(3, 4) }),
            day('2026-11-09', { percent: 100, purpose: 'formative', questions: answers(9, 9) })
        ],
        standard: standard()
    });
    assert.deepEqual([basis.correct, basis.total, basis.method, basis.unitemised], [3, 4, 'latest', false]);
    assert.deepEqual(basis.sources.map((source) => source.title), ['Quiz 2026-11-01']);
});

test('an average or median lists every result it read', () => {
    const rows = ['2026-11-01', '2026-11-02', '2026-11-03', '2026-11-04']
        .map((date) => day(date, { percent: 75, questions: answers(3, 4) }));
    const of = (aggregation) => reportedLevelFor({ evidenceRows: rows, standard: standard(), policy: { aggregation } }).basis;
    assert.deepEqual([of('median_last_3').method, of('median_last_3').total, of('median_last_3').sources.length], ['median_last_3', 12, 3]);
    assert.deepEqual([of('decaying_average').total, of('decaying_average').sources.length], [16, 4]);
});

test('the better of the last two names the result that was used', () => {
    const { basis } = reportedLevelFor({
        evidenceRows: [day('2026-11-01', { percent: 85 }), day('2026-11-08', { percent: 45 })],
        standard: standard(),
        policy: { reassessment: { scoring: 'highest_of_last_two' } }
    });
    assert.equal(basis.method, 'highest_of_last_two');
    assert.deepEqual(basis.sources.map((source) => source.title), ['Quiz 2026-11-01']);
    assert.equal(basis.unitemised, true);
});

test('a teacher score is marked as such, alone or among quizzes', () => {
    const alone = reportedLevelFor({ evidenceRows: [quickScore(3)], standard: standard() }).basis;
    assert.deepEqual([alone.teacherScoreOnly, alone.includesTeacherScore, alone.total], [true, true, 0]);
    const mixed = reportedLevelFor({
        evidenceRows: [quickScore(3), row({ percent: 90, questions: answers(9, 10) })],
        standard: standard()
    }).basis;
    assert.deepEqual([mixed.teacherScoreOnly, mixed.includesTeacherScore, mixed.total], [false, true, 10]);
});

test('only summative rows that are not teaching-only count on the report card', () => {
    assert.equal(countsForReport(row()), true);
    assert.equal(countsForReport(row({ purpose: 'formative' })), false);
    assert.equal(countsForReport(row({ purpose: 'unclassified' })), false);
    assert.equal(countsForReport(row({ teachingOnly: true })), false);
    assert.equal(countsForReport(undefined), false);
});
