import assert from 'node:assert/strict';
import test from 'node:test';

import { buildReportPicture, publicReport } from '../services/curriculumLoop/reportPicture.js';

const cell = (level, overrides = {}) => ({
    studentId: 's1', standardId: 'std-1', reported: { level, overridden: false }, ...overrides
});

const source = (overrides = {}) => ({
    sourceType: 'in_app_quiz', sourceId: 'q1', title: 'Quiz', date: '2026-11-01', countsForReport: true, ...overrides
});

const levelsOf = (levelCount, values) => buildReportPicture({
    policy: { levelCount }, cells: values.map((value) => cell(value))
}).levels;

test('levels fall on the same names as the Reported level view, on every scale', () => {
    assert.deepEqual(levelsOf(3, [1, 2, 3]), { beginning: 1, developing: 1, meets: 1, exceeds: 0 });
    assert.deepEqual(levelsOf(4, [0, 1, 2, 3, 4]), { beginning: 2, developing: 1, meets: 1, exceeds: 1 });
    assert.deepEqual(levelsOf(5, [1, 2, 3, 4, 5]), { beginning: 1, developing: 2, meets: 1, exceeds: 1 });
    assert.deepEqual(buildReportPicture({ cells: [cell(3)] }).levels.meets, 1);
});

test('a student without a level is not counted, and never as a zero', () => {
    const report = buildReportPicture({
        cells: [
            cell(3),
            cell(null, { studentId: 's2' }),
            cell(2, { studentId: 's3', standardId: 'std-2', reported: { level: 2, overridden: true } }),
            'not a cell', null, {}
        ]
    });
    assert.equal(report.scored, 2);
    assert.equal(report.studentCount, 2);
    assert.equal(report.standardCount, 2);
    assert.equal(report.overrideCount, 1);
});

test('missing results give an empty picture instead of an error', () => {
    assert.deepEqual(buildReportPicture(), {
        levels: { beginning: 0, developing: 0, meets: 0, exceeds: 0 },
        scored: 0, studentCount: 0, standardCount: 0, quizCount: 0, quizzes: [],
        teacherCheckCount: 0, overrideCount: 0, includesEverydayWork: false
    });
});

test('practice-only work never appears, and teacher checks are counted apart', () => {
    const report = buildReportPicture({
        sources: [
            source(),
            source({ sourceType: 'live_lesson', sourceId: 'l1', countsForReport: false }),
            source({ sourceId: 'c1', workType: 'classwork', countsForReport: false }),
            source({ sourceId: 'h1', workType: 'homework', countsForReport: false }),
            source({ sourceType: 'teacher_check', sourceId: 't1' })
        ]
    });
    assert.deepEqual(report.quizzes.map((quiz) => quiz.sourceId), ['q1']);
    assert.equal(report.quizCount, 1);
    assert.equal(report.teacherCheckCount, 1);
    assert.equal(report.includesEverydayWork, false);
});

test('the panel is told when the school lets everyday work count', () => {
    const includes = (overrides) => buildReportPicture({ sources: [source(overrides)] }).includesEverydayWork;
    assert.equal(includes({ workType: 'homework' }), true);
    assert.equal(includes({ sourceType: 'live_lesson' }), true);
    assert.equal(includes({ workType: 'quiz' }), false);
});

test('the newest five quizzes are listed, without source ids', () => {
    const sources = [3, 7, 1, 5, 2, 6, 4].map((day) => source({ sourceId: `q${day}`, title: `Quiz ${day}`, date: `2026-11-0${day}` }));
    const report = publicReport(buildReportPicture({ sources }));
    assert.equal(report.quizCount, 7);
    assert.deepEqual(report.quizzes.map((quiz) => quiz.title), ['Quiz 7', 'Quiz 6', 'Quiz 5', 'Quiz 4', 'Quiz 3']);
    assert.deepEqual(report.quizzes[0], {
        key: 'quiz-1', sourceType: 'in_app_quiz', title: 'Quiz 7', date: '2026-11-07',
        studentCount: 0, averagePercent: null, averageMarks: null, maxMarks: null
    });
});
