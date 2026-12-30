import test from 'node:test';
import assert from 'node:assert/strict';

import {
    SUPPORT_OUTCOMES,
    buildCycleOutcomes,
    studentSupportOutcome
} from '../services/curriculumLoop/decisions/supportOutcome.js';

const STANDARD = '65f000000000000000000003';
const START = '2026-11-30T10:00:00.000Z';

const makeCycle = (overrides = {}) => ({
    _id: '65f000000000000000000100',
    standard: STANDARD,
    status: 'open',
    students: ['s1', 's2'],
    baseline: { at: START },
    ...overrides
});

const makeCells = (levels = { s1: 'met', s2: 'not_yet' }) => Object.entries(levels)
    .map(([studentId, level]) => ({ studentId, standardId: STANDARD, level }));

const makeRow = (studentId, date, extra = {}) => ({
    studentId,
    standardId: STANDARD,
    date,
    ...extra
});

test('evidence dated at or before the cycle start never counts as after', () => {
    const outcomes = buildCycleOutcomes({
        cycle: makeCycle(),
        cells: makeCells(),
        evidenceRows: [
            makeRow('s1', START),
            makeRow('s2', '2026-11-30T09:00:00.000Z')
        ]
    });

    assert.deepEqual(outcomes.students.map((student) => student.outcome), [
        SUPPORT_OUTCOMES.NO_NEW_EVIDENCE,
        SUPPORT_OUTCOMES.NO_NEW_EVIDENCE
    ]);
    assert.equal(outcomes.counts.noNewEvidence, 2);
    assert.equal(outcomes.counts.metAfterSupport, 0);
});

test('a met status without new evidence is never counted as improvement', () => {
    const outcomes = buildCycleOutcomes({
        cycle: makeCycle({ students: ['s1'] }),
        cells: makeCells({ s1: 'met' }),
        evidenceRows: []
    });

    assert.equal(outcomes.students[0].outcome, SUPPORT_OUTCOMES.NO_NEW_EVIDENCE);
    assert.equal(outcomes.counts.metAfterSupport, 0);
});

test('new evidence decides the outcome: met after support or still not yet', () => {
    const outcomes = buildCycleOutcomes({
        cycle: makeCycle(),
        cells: makeCells(),
        evidenceRows: [
            makeRow('s1', '2026-12-01T10:00:00.000Z'),
            makeRow('s2', '2026-12-01T10:00:00.000Z')
        ]
    });

    assert.equal(outcomes.students[0].outcome, SUPPORT_OUTCOMES.MET_AFTER_SUPPORT);
    assert.equal(outcomes.students[1].outcome, SUPPORT_OUTCOMES.STILL_NOT_YET);
    assert.deepEqual(outcomes.counts, {
        supported: 2,
        done: 0,
        metAfterSupport: 1,
        stillNotYet: 1,
        practiceNotDone: 0,
        noNewEvidence: 0
    });
});

test('practice_not_done comes before no_new_evidence', () => {
    const outcomes = buildCycleOutcomes({
        cycle: makeCycle({ students: ['s1'] }),
        cells: makeCells({ s1: 'not_yet' }),
        evidenceRows: [],
        practiceRequired: true,
        practiceDoneStudentIds: new Set()
    });

    assert.equal(outcomes.students[0].outcome, SUPPORT_OUTCOMES.PRACTICE_NOT_DONE);
    assert.equal(outcomes.counts.practiceNotDone, 1);
    assert.equal(outcomes.counts.noNewEvidence, 0);
});

test('a finished practice falls back to waiting for evidence', () => {
    const outcomes = buildCycleOutcomes({
        cycle: makeCycle({ students: ['s1'] }),
        cells: makeCells({ s1: 'not_yet' }),
        evidenceRows: [],
        practiceRequired: true,
        practiceDoneStudentIds: new Set(['s1'])
    });

    assert.equal(outcomes.students[0].outcome, SUPPORT_OUTCOMES.NO_NEW_EVIDENCE);
});

test('new evidence outranks the practice state', () => {
    const outcomes = buildCycleOutcomes({
        cycle: makeCycle({ students: ['s1', 's2'] }),
        cells: makeCells(),
        evidenceRows: [
            makeRow('s1', '2026-12-01T10:00:00.000Z'),
            makeRow('s2', '2026-12-01T10:00:00.000Z')
        ],
        practiceRequired: true,
        practiceDoneStudentIds: new Set()
    });

    assert.equal(outcomes.students[0].outcome, SUPPORT_OUTCOMES.MET_AFTER_SUPPORT);
    assert.equal(outcomes.students[1].outcome, SUPPORT_OUTCOMES.STILL_NOT_YET);
    assert.equal(outcomes.counts.practiceNotDone, 0);
});

test('evidence for another student or standard never counts', () => {
    const outcomes = buildCycleOutcomes({
        cycle: makeCycle({ students: ['s1'] }),
        cells: makeCells({ s1: 'not_yet' }),
        evidenceRows: [
            makeRow('s2', '2026-12-01T10:00:00.000Z'),
            makeRow('s1', '2026-12-01T10:00:00.000Z', { standardId: 'another-standard' })
        ]
    });

    assert.equal(outcomes.students[0].outcome, SUPPORT_OUTCOMES.NO_NEW_EVIDENCE);
});

test('old cycles fall back to createdAt, and a missing start proves nothing', () => {
    const fromCreatedAt = buildCycleOutcomes({
        cycle: makeCycle({ students: ['s1'], baseline: {}, createdAt: '2026-11-30T09:00:00.000Z' }),
        cells: makeCells({ s1: 'met' }),
        evidenceRows: [makeRow('s1', START)]
    });
    assert.equal(fromCreatedAt.students[0].outcome, SUPPORT_OUTCOMES.MET_AFTER_SUPPORT);

    const noStart = buildCycleOutcomes({
        cycle: makeCycle({ students: ['s1'], baseline: {}, createdAt: null }),
        cells: makeCells({ s1: 'met' }),
        evidenceRows: [makeRow('s1', START)]
    });
    assert.equal(noStart.students[0].outcome, SUPPORT_OUTCOMES.NO_NEW_EVIDENCE);
});

// One quiz that counts on the report card.
const makeResult = (studentId, date, percent, extra = {}) => makeRow(studentId, date, {
    sourceType: 'standards_test', sourceId: `quiz-${studentId}`, purpose: 'summative', percent, scoredPoints: 5, ...extra
});

test('readyToClose needs every student to have passed on the report card', () => {
    const metAfterSupport = buildCycleOutcomes({
        cycle: makeCycle(),
        cells: makeCells({ s1: 'met', s2: 'met' }),
        evidenceRows: [
            makeResult('s1', '2026-12-01T10:00:00.000Z', 90),
            makeResult('s2', '2026-12-01T10:00:00.000Z', 90)
        ]
    });
    assert.equal(metAfterSupport.readyToClose, true);

    const oneStillNotYet = buildCycleOutcomes({
        cycle: makeCycle(),
        cells: makeCells(),
        evidenceRows: [
            makeResult('s1', '2026-12-01T10:00:00.000Z', 90),
            makeResult('s2', '2026-12-01T10:00:00.000Z', 40)
        ]
    });
    assert.equal(oneStillNotYet.readyToClose, false);

    // A submitted re-check alone never makes the round ready to close.
    const recheckOnly = buildCycleOutcomes({
        cycle: makeCycle(),
        cells: makeCells(),
        evidenceRows: [makeResult('s1', '2026-12-01T10:00:00.000Z', 90)],
        recheckSubmittedStudentIds: new Set(['s2'])
    });
    assert.equal(recheckOnly.readyToClose, false);

    const closed = buildCycleOutcomes({
        cycle: makeCycle({ status: 'closed' }),
        cells: makeCells({ s1: 'met', s2: 'met' }),
        evidenceRows: [
            makeResult('s1', '2026-12-01T10:00:00.000Z', 90),
            makeResult('s2', '2026-12-01T10:00:00.000Z', 90)
        ]
    });
    assert.equal(closed.readyToClose, false);

    const noStudents = buildCycleOutcomes({
        cycle: makeCycle({ students: [] }),
        cells: makeCells(),
        evidenceRows: []
    });
    assert.equal(noStudents.readyToClose, false);
});

test('studentSupportOutcome keeps the documented priority', () => {
    assert.equal(
        studentSupportOutcome({ level: 'not_yet', newEvidenceCount: 0, practiceRequired: true, practiceDone: false }),
        SUPPORT_OUTCOMES.PRACTICE_NOT_DONE
    );
    assert.equal(
        studentSupportOutcome({ level: 'met', newEvidenceCount: 1, practiceRequired: true, practiceDone: false }),
        SUPPORT_OUTCOMES.MET_AFTER_SUPPORT
    );
    assert.equal(
        studentSupportOutcome({ level: 'met', newEvidenceCount: 0 }),
        SUPPORT_OUTCOMES.NO_NEW_EVIDENCE
    );
});

test('a failed re-check never shows the round as ready to close', () => {
    const outcomes = buildCycleOutcomes({
        cycle: makeCycle(),
        cells: makeCells({ s1: 'met', s2: 'not_yet' }),
        evidenceRows: [
            makeRow('s1', '2026-12-01T10:00:00.000Z'),
            makeRow('s2', '2026-12-01T10:00:00.000Z')
        ],
        recheckSubmittedStudentIds: new Set(['s1', 's2'])
    });

    assert.equal(outcomes.students[1].outcome, SUPPORT_OUTCOMES.STILL_NOT_YET);
    assert.equal(outcomes.readyToClose, false);
});

test('practice answers never mark met after support before a re-check', () => {
    const practiceId = '65f000000000000000000200';
    const cycle = makeCycle({
        students: ['s1'],
        actions: [{ type: 'practice', refId: practiceId }]
    });
    const bySourceType = buildCycleOutcomes({
        cycle,
        cells: makeCells({ s1: 'met' }),
        evidenceRows: [makeRow('s1', '2026-12-01T10:00:00.000Z', { sourceType: 'standards_practice' })]
    });
    assert.equal(bySourceType.students[0].outcome, SUPPORT_OUTCOMES.NO_NEW_EVIDENCE);
    assert.equal(bySourceType.readyToClose, false);

    const byPracticeAction = buildCycleOutcomes({
        cycle,
        cells: makeCells({ s1: 'met' }),
        evidenceRows: [makeRow('s1', '2026-12-01T10:00:00.000Z', { sourceType: 'in_app_quiz', sourceId: practiceId })]
    });
    assert.equal(byPracticeAction.students[0].outcome, SUPPORT_OUTCOMES.NO_NEW_EVIDENCE);

    const withRecheck = buildCycleOutcomes({
        cycle,
        cells: makeCells({ s1: 'met' }),
        evidenceRows: [
            makeRow('s1', '2026-12-01T10:00:00.000Z', { sourceType: 'standards_practice' }),
            makeResult('s1', '2026-12-02T10:00:00.000Z', 85)
        ]
    });
    assert.equal(withRecheck.students[0].outcome, SUPPORT_OUTCOMES.MET_AFTER_SUPPORT);
    assert.equal(withRecheck.readyToClose, true);
});
