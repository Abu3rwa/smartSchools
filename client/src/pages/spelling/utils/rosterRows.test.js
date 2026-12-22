import assert from 'node:assert/strict';
import test from 'node:test';
import { getRosterRow, resumeWeekForGrade, sortRosterRows } from './rosterRows.js';

const student = (firstName, spelling = {}) => ({ _id: firstName, firstName, lastName: 'Test', spelling });
const liveSession = {
    status: 'in-progress', curriculumGrade: 'G2', curriculumWeek: 7,
    currentWord: 'river', currentWordIsRetest: true, attempts: [{}, {}], mistakeCount: 1
};

test('a live session in the assigned grade shows its word, week and mistakes', () => {
    const row = getRosterRow({ student: student('Amal'), level: { grade: 'G2', week: 3 }, session: liveSession });
    assert.equal(row.gradeMismatch, false);
    assert.equal(row.week, 7);
    assert.equal(row.wordNumber, 3);
    assert.equal(row.currentWord, 'river');
    assert.equal(row.isRetest, true);
    assert.equal(row.mistakes, 1);
});

test('a live session in another grade keeps the assigned week and hides the other grade details', () => {
    const row = getRosterRow({ student: student('Amal'), level: { grade: 'KG', week: 3 }, session: liveSession });
    assert.equal(row.gradeMismatch, true);
    assert.equal(row.week, 3);
    assert.equal(row.wordNumber, null);
    assert.equal(row.currentWord, null);
    assert.equal(row.mistakes, null);
});

test('a scheduled session has no progress yet', () => {
    const row = getRosterRow({
        student: student('Amal'), level: { grade: 'G2' }, session: { status: 'scheduled', curriculumGrade: 'G2' }
    });
    assert.equal(row.isScheduled, true);
    assert.equal(row.wordNumber, null);
    assert.equal(row.mistakes, null);
});

test('the resume week comes from saved grade progress, else week 1', () => {
    const amal = student('Amal', { progressByGrade: [{ grade: 'G1', week: 9 }] });
    assert.equal(resumeWeekForGrade(amal, 'G1'), 9);
    assert.equal(resumeWeekForGrade(amal, 'G3'), 1);
    assert.equal(resumeWeekForGrade(amal, 'G1', [{ grade: 'G1', week: 11 }]), 11);
});

test('sorting by mistakes keeps students without a live session last in both directions', () => {
    const rows = [['Zed', 2], ['Idle', null], ['Amal', 0]]
        .map(([name, mistakes]) => ({ student: student(name), mistakes }));
    const names = (direction) => sortRosterRows(rows, { key: 'mistakes', direction }, 'en')
        .map((row) => row.student.firstName);
    assert.deepEqual(names('desc'), ['Zed', 'Amal', 'Idle']);
    assert.deepEqual(names('asc'), ['Amal', 'Zed', 'Idle']);
    assert.deepEqual(sortRosterRows(rows, { key: null }, 'en'), rows);
    assert.deepEqual(
        sortRosterRows(rows, { key: 'name', direction: 'asc' }, 'en').map((row) => row.student.firstName),
        ['Amal', 'Idle', 'Zed']
    );
});
