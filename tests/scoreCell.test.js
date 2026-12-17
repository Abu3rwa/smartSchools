import test from 'node:test';
import assert from 'node:assert/strict';

import {
    CELL_STATES,
    TEACHING_STATUSES,
    canStartSupportRound,
    evidenceSourceKey,
    percentToScale4,
    rowPoints,
    scoreCell,
    statusForPercent,
    summarizeStandardCells
} from '../services/curriculumLoop/decisions/scoreCell.js';
import { normalizeTeachingStatusSettings } from '../utils/teachingStatusSettings.js';

const STANDARD = 'std-1';
const NOW = '2026-12-17T12:00:00.000Z';
const settings = normalizeTeachingStatusSettings({});

const row = (sourceType, sourceId, date, earned, possible, extra = {}) => ({
    studentId: 's1',
    standardId: STANDARD,
    sourceType,
    sourceId,
    date,
    earned,
    possible,
    percent: possible > 0 ? (earned / possible) * 100 : 0,
    scoredPoints: possible,
    ...extra
});

const live = (id, date, earned, possible, extra) => row('live_lesson', id, date, earned, possible, extra);
const form = (id, date, earned, possible, extra) => row('google_form', id, date, earned, possible, extra);
const quiz = (id, date, earned, possible, extra) => row('gradebook_assessment', id, date, earned, possible, { category: 'quiz', ...extra });

test('the plan example: live lesson 6/15 + Google Form 20/25 = 26/40 = 65% = 2.60', () => {
    const cell = scoreCell([
        live('L1', '2026-12-10', 6, 15),
        form('F1', '2026-12-12', 20, 25)
    ], settings, { now: NOW, standardId: STANDARD });

    assert.equal(cell.state, CELL_STATES.SCORED);
    assert.equal(cell.percent, 65);
    assert.equal(cell.scale4, 2.6);
    assert.equal(cell.status, TEACHING_STATUSES.APPROACHING);
    assert.equal(cell.questionsUsed, 40);
    assert.equal(cell.sourcesUsed, 2);
});

test('answered but none right is 0.00 and Not yet', () => {
    const cell = scoreCell([
        live('L1', '2026-12-10', 0, 6),
        quiz('Q1', '2026-12-11', 0, 6)
    ], settings, { now: NOW });

    assert.equal(cell.state, CELL_STATES.SCORED);
    assert.equal(cell.percent, 0);
    assert.equal(cell.scale4, 0);
    assert.equal(cell.status, TEACHING_STATUSES.NOT_YET);
    assert.equal(canStartSupportRound(cell), true);
});

test('no answers on the standard is a blank cell, not counted', () => {
    const cell = scoreCell([
        { ...live('L1', '2026-12-10', 5, 5), standardId: 'another-standard' }
    ], settings, { now: NOW, standardId: STANDARD });

    assert.equal(cell.state, CELL_STATES.NOT_COUNTED);
    assert.equal(cell.scale4, null);
    assert.equal(cell.status, null);
    assert.equal(canStartSupportRound(cell), false);
});

test('the 0-4 conversion follows the band cut-offs and never crosses a band', () => {
    assert.equal(percentToScale4(0), 0);
    assert.equal(percentToScale4(25), 1);
    assert.equal(percentToScale4(50), 2);
    assert.equal(percentToScale4(65), 2.6);
    assert.equal(percentToScale4(74.99), 2.99);
    assert.equal(percentToScale4(75), 3);
    assert.equal(percentToScale4(80.5), 3.36);
    assert.equal(percentToScale4(89.99), 3.99);
    assert.equal(percentToScale4(90), 4);
    assert.equal(percentToScale4(100), 4);

    // Moving a cut-off moves the conversion with it.
    assert.equal(percentToScale4(80, { notYetPercent: 50, meetsPercent: 80, exceedsPercent: 95 }), 3);
    assert.equal(percentToScale4(65, { notYetPercent: 50, meetsPercent: 80, exceedsPercent: 95 }), 2.5);

    assert.equal(statusForPercent(49.9), TEACHING_STATUSES.NOT_YET);
    assert.equal(statusForPercent(50), TEACHING_STATUSES.APPROACHING);
    assert.equal(statusForPercent(75), TEACHING_STATUSES.MEETS);
    assert.equal(statusForPercent(90), TEACHING_STATUSES.EXCEEDS);
});

test('each standard uses its own most recent work, however old, and shows its age', () => {
    const cell = scoreCell([
        live('L1', '2026-10-01', 8, 10),
        quiz('Q1', '2026-10-05', 9, 10),
        { ...quiz('Q2', '2026-12-15', 0, 10), standardId: 'other' }
    ], settings, { now: NOW, standardId: STANDARD });

    assert.equal(cell.state, CELL_STATES.SCORED);
    assert.equal(cell.percent, 85);
    assert.equal(cell.status, TEACHING_STATUSES.MEETS);
    assert.equal(cell.ageWeeks, 10);
    assert.equal(cell.stale, true);

    const fresh = scoreCell([
        live('L1', '2026-12-10', 8, 10),
        quiz('Q1', '2026-12-14', 9, 10)
    ], settings, { now: NOW });
    assert.equal(fresh.stale, false);
    assert.equal(fresh.ageDays, 3);
});

test('whole assessments are added newest first until 10 questions and 2 sources', () => {
    const cell = scoreCell([
        live('L1', '2026-12-14', 2, 4),
        quiz('Q1', '2026-12-15', 2, 4),
        form('F1', '2026-12-10', 4, 4),
        quiz('Q0', '2026-12-01', 0, 4)
    ], settings, { now: NOW });

    // 4 + 4 = 8 questions is below the floor, so the form before them is
    // added whole: 12 questions. The oldest quiz is not needed.
    assert.equal(cell.state, CELL_STATES.SCORED);
    assert.equal(cell.sourcesUsed, 3);
    assert.equal(cell.questionsUsed, 12);
    assert.equal(cell.percent, 66.67);
    assert.deepEqual(cell.sourceIds.map((source) => source.sourceId).sort(), ['F1', 'L1', 'Q1']);
});

test('the last live lesson and the last assignment are taken first', () => {
    const cell = scoreCell([
        quiz('Q2', '2026-12-16', 10, 10),
        quiz('Q1', '2026-12-15', 10, 10),
        live('L1', '2026-12-10', 0, 10)
    ], settings, { now: NOW });

    assert.deepEqual(cell.sourceIds.map((source) => source.sourceId), ['Q2', 'L1']);
    assert.equal(cell.percent, 50);
});

test('below the floor with all the work there is gives an early read that cannot start a round', () => {
    const cell = scoreCell([
        live('L1', '2026-12-10', 1, 5)
    ], settings, { now: NOW });

    assert.equal(cell.state, CELL_STATES.EARLY_READ);
    assert.equal(cell.status, null);
    assert.equal(cell.leaning, TEACHING_STATUSES.NOT_YET);
    assert.equal(cell.questionsUsed, 5);
    assert.equal(cell.questionsNeeded, 5);
    assert.equal(canStartSupportRound(cell), false);
});

test('a passed re-check is a reset point: older evidence is dropped', () => {
    const rows = [
        live('L1', '2026-12-01', 0, 10),
        quiz('Q1', '2026-12-02', 1, 10),
        quiz('R1', '2026-12-12', 9, 10),
        live('L2', '2026-12-14', 8, 10)
    ];
    const withoutReset = scoreCell(rows, settings, { now: NOW });
    assert.equal(withoutReset.sourcesUsed, 2);

    const withReset = scoreCell(rows, settings, { now: NOW, resetAt: '2026-12-12' });
    assert.equal(withReset.percent, 85);
    assert.ok(withReset.sourceIds.every((source) => ['R1', 'L2'].includes(source.sourceId)));

    const onlyRecheck = scoreCell(rows, settings, { now: NOW, resetAt: '2026-12-13' });
    assert.equal(onlyRecheck.sourcesUsed, 1);
    assert.equal(onlyRecheck.state, CELL_STATES.EARLY_READ);
});

test('absent from the live lesson: the last two assignments are used by default', () => {
    const rows = [
        live('L0', '2026-11-20', 0, 10),
        quiz('Q1', '2026-12-10', 8, 10),
        quiz('Q2', '2026-12-12', 9, 10)
    ];
    const cell = scoreCell(rows, settings, { now: NOW, classLatestLiveAt: '2026-12-14' });
    assert.equal(cell.absentFromLatestLive, true);
    assert.deepEqual(cell.sourceIds.map((source) => source.sourceId), ['Q2', 'Q1']);
    assert.equal(cell.percent, 85);

    const earlyReadSettings = normalizeTeachingStatusSettings({ basic: { absentFromLive: 'early_read' } });
    const early = scoreCell(rows, earlyReadSettings, { now: NOW, classLatestLiveAt: '2026-12-14' });
    assert.equal(early.state, CELL_STATES.EARLY_READ);
});

test('pre-checks and pending scores are ignored by default', () => {
    const cell = scoreCell([
        live('L1', '2026-12-10', 8, 10),
        quiz('Q1', '2026-12-12', 8, 10),
        quiz('P1', '2026-12-16', 0, 10, { role: 'pre_check' }),
        quiz('X1', '2026-12-16', 0, 10, { pending: true })
    ], settings, { now: NOW });
    assert.equal(cell.percent, 80);

    const counted = scoreCell([
        live('L1', '2026-12-10', 8, 10),
        quiz('P1', '2026-12-16', 0, 10, { role: 'pre_check' })
    ], normalizeTeachingStatusSettings({ advanced: { preChecks: 'count' } }), { now: NOW });
    assert.equal(counted.percent, 40);
});

test('sources switched off or weighted 0 never count; weights change the pool', () => {
    const rows = [
        live('L1', '2026-12-10', 0, 10),
        quiz('Q1', '2026-12-12', 10, 10)
    ];
    const noLive = scoreCell(rows, normalizeTeachingStatusSettings({ basic: { sources: { live_lesson: false } } }), { now: NOW });
    assert.equal(noLive.percent, 100);
    assert.equal(noLive.sourcesUsed, 1);

    const heavyQuiz = scoreCell(rows, normalizeTeachingStatusSettings({ advanced: { sourceWeights: { quiz: 3 } } }), { now: NOW });
    assert.equal(heavyQuiz.percent, 75);

    const zeroLive = scoreCell(rows, normalizeTeachingStatusSettings({ advanced: { sourceWeights: { live_lesson: 0 } } }), { now: NOW });
    assert.equal(zeroLive.sourcesUsed, 1);
});

test('multiple choice counts for half a question when question-type weights are on', () => {
    const questions = [
        { questionKey: 'a', isCorrect: true, questionType: 'multiple_choice' },
        { questionKey: 'b', isCorrect: true, questionType: 'multiple_choice' },
        { questionKey: 'c', isCorrect: false, questionType: 'short_answer' }
    ];
    assert.deepEqual(rowPoints({ questions }), { correct: 1, possible: 2, questionCount: 3 });
    assert.deepEqual(rowPoints({ questions }, { weightQuestionTypes: false }), { correct: 2, possible: 3, questionCount: 3 });
});

test('the teacher view dropdown filters the shown sources with an N of M note', () => {
    const rows = [
        live('L1', '2026-12-10', 6, 10),
        quiz('Q1', '2026-12-12', 8, 10),
        form('F1', '2026-12-05', 2, 10)
    ];
    const one = scoreCell(rows, settings, { now: NOW, viewSources: 1 });
    assert.equal(one.sourcesUsed, 1);
    assert.equal(one.sourcesRequested, 1);
    assert.equal(one.state, CELL_STATES.SCORED);

    const five = scoreCell(rows, settings, { now: NOW, viewSources: 5 });
    assert.equal(five.sourcesUsed, 3);
    assert.equal(five.sourcesRequested, 5);
    assert.equal(five.state, CELL_STATES.SCORED);

    // The question floor still applies in the teacher view.
    const short = scoreCell([live('L1', '2026-12-10', 1, 4), quiz('Q1', '2026-12-12', 1, 4)], settings, { now: NOW, viewSources: 1 });
    assert.equal(short.state, CELL_STATES.EARLY_READ);
});

test('evidence sources map to the six plan sources', () => {
    assert.equal(evidenceSourceKey({ sourceType: 'live_lesson' }), 'live_lesson');
    assert.equal(evidenceSourceKey({ sourceType: 'google_form' }), 'google_form');
    assert.equal(evidenceSourceKey({ sourceType: 'in_app_quiz' }), 'in_app');
    assert.equal(evidenceSourceKey({ sourceType: 'standards_test' }), 'in_app');
    assert.equal(evidenceSourceKey({ sourceType: 'gradebook_assessment', category: 'Homework' }), 'homework');
    assert.equal(evidenceSourceKey({ sourceType: 'gradebook_assessment', category: 'classwork' }), 'classwork');
    assert.equal(evidenceSourceKey({ sourceType: 'gradebook_assessment' }), 'quiz');
});

test('the class summary counts scored and not counted students apart', () => {
    const cells = [
        scoreCell([live('L1', '2026-12-10', 0, 10), quiz('Q1', '2026-12-12', 0, 10)], settings, { now: NOW }),
        scoreCell([live('L1', '2026-12-10', 10, 10), quiz('Q1', '2026-12-12', 10, 10)], settings, { now: NOW }),
        scoreCell([live('L1', '2026-12-10', 6, 10), quiz('Q1', '2026-12-12', 7, 10)], settings, { now: NOW }),
        scoreCell([live('L1', '2026-12-10', 1, 3)], settings, { now: NOW }),
        scoreCell([], settings, { now: NOW })
    ];
    const summary = summarizeStandardCells(cells);
    assert.equal(summary.scored, 3);
    assert.equal(summary.earlyRead, 1);
    assert.equal(summary.notCounted, 1);
    assert.equal(summary.notYet, 1);
    assert.equal(summary.approaching, 1);
    assert.equal(summary.exceeds, 1);
    assert.equal(summary.averageScale4, 2.2);
});
