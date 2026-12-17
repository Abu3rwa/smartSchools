import assert from 'node:assert/strict';
import test from 'node:test';

import {
    classCoverage,
    groupMostMissed,
    teachingStandardSummary
} from '../services/curriculumLoop/decisions/teachingDecisions.js';

const cell = (state, status, sourceIds = []) => ({ state, status, sourceIds });

const row = (sourceId, answers, extra = {}) => ({
    sourceType: 'google_form',
    sourceId,
    sourceTitle: `Form ${sourceId}`,
    questions: answers.map(([questionKey, isCorrect]) => ({ questionKey, isCorrect })),
    ...extra
});

test('coverage needs a share of the class, not a fixed number of students', () => {
    assert.deepEqual(classCoverage({ scored: 3, total: 5, minPercent: 60 }), {
        scored: 3, total: 5, minPercent: 60, required: 3, needed: 0, enough: true
    });
    const short = classCoverage({ scored: 10, total: 25, minPercent: 60 });
    assert.equal(short.required, 15);
    assert.equal(short.needed, 5);
    assert.equal(short.enough, false);
    // A class of 4 is not blocked by a minimum head count.
    assert.equal(classCoverage({ scored: 3, total: 4, minPercent: 60 }).enough, true);
    assert.equal(classCoverage({ scored: 0, total: 0 }).enough, false);
});

test('each student lands in one status, and early reads never count as Not yet', () => {
    const summary = teachingStandardSummary([
        { studentId: 'a', cell: cell('scored', 'not_yet') },
        { studentId: 'b', cell: cell('scored', 'approaching') },
        { studentId: 'c', cell: cell('scored', 'meets') },
        { studentId: 'd', cell: cell('scored', 'exceeds') },
        { studentId: 'e', cell: { state: 'early_read', status: null, leaning: 'not_yet' } },
        { studentId: 'f', cell: cell('not_counted', null) }
    ], { coverageMinPercent: 60 });
    assert.deepEqual(summary.counts, {
        notYet: 1, approaching: 1, meets: 1, exceeds: 1, earlyRead: 1, notCounted: 1, scored: 4
    });
    assert.deepEqual(summary.studentIds.notYet, ['a']);
    assert.deepEqual(summary.studentIds.earlyRead, ['e']);
    assert.equal(summary.coverage.enough, true);
});

test('the Not yet group lists the questions it missed most, from the work its scores used', () => {
    const used = [{ sourceType: 'google_form', sourceId: 'f1' }];
    const entries = [
        { studentId: 'a', cell: cell('scored', 'not_yet', used), rows: [row('f1', [['q1', false], ['q2', false], ['q3', true]])] },
        { studentId: 'b', cell: cell('scored', 'not_yet', used), rows: [
            row('f1', [['q1', false], ['q2', true], ['q3', true]]),
            // An older form the score did not use is ignored.
            row('f0', [['old', false]])
        ] }
    ];
    const missed = groupMostMissed(entries);
    assert.deepEqual(missed.map((entry) => [entry.questionKey, entry.missed, entry.answered]), [
        ['q1', 2, 2],
        ['q2', 1, 2]
    ]);
    assert.equal(missed[0].sourceTitle, 'Form f1');
});

test('only Not yet students feed the most-missed list', () => {
    const used = [{ sourceType: 'google_form', sourceId: 'f1' }];
    const summary = teachingStandardSummary([
        { studentId: 'a', cell: cell('scored', 'not_yet', used), rows: [row('f1', [['q1', false]])] },
        { studentId: 'b', cell: cell('scored', 'approaching', used), rows: [row('f1', [['q2', false]])] }
    ]);
    assert.deepEqual(summary.mostMissed.map((entry) => entry.questionKey), ['q1']);
});
