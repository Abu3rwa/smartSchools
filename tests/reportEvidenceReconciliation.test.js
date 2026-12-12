import test from 'node:test';
import assert from 'node:assert/strict';

import Attendance from '../models/Attendance.js';
import SpellingSession from '../models/SpellingSession.js';
import SpellingRetestItem from '../models/SpellingRetestItem.js';
import LiveSession from '../models/LiveSession.js';
import LiveResponse from '../models/LiveResponse.js';
import StandardsGradebookEntry from '../models/StandardsGradebookEntry.js';
import StudentBehavior from '../models/StudentBehavior.js';
import Assignment from '../models/Assignment.js';
import Grade from '../models/Grade.js';
import GoogleFormSubmission from '../models/GoogleFormSubmission.js';
import WritingProject from '../models/WritingProject.js';
import HomeworkAssignment from '../models/HomeworkAssignment.js';
import HomeworkSubmission from '../models/HomeworkSubmission.js';

import gradeService from '../services/gradeService.js';
import { buildEvidencePack } from '../services/reportEvidence/index.js';
import { collect as collectAttendance } from '../services/reportEvidence/attendance.js';
import { collect as collectSpelling } from '../services/reportEvidence/spelling.js';
import { collect as collectGrades } from '../services/reportEvidence/grades.js';
import { collect as collectLiveLessons } from '../services/reportEvidence/liveLessons.js';
import { createStandardsCollector } from '../services/reportEvidence/standards.js';
import { collect as collectBehavior } from '../services/reportEvidence/behavior.js';
import { collect as collectHomework } from '../services/reportEvidence/homework.js';
import {
    processGradebookData,
    getStudentOverallAverage
} from '../client/src/pages/gradebook/GradebookPage/utils/gradebookPresentation.js';

const SCHOOL = 'a'.repeat(24);
const STUDENT = 'e'.repeat(24);
const CLASS = 'f'.repeat(24);
const STANDARD = 'b'.repeat(24);
const SUBJECT = '8'.repeat(24);
const OTHER_STUDENT = '9'.repeat(24);

const chain = (value) => {
    const q = {
        select: () => q,
        sort: () => q,
        limit: () => q,
        populate: () => q,
        lean: async () => value,
        then: (resolve, reject) => Promise.resolve(value).then(resolve, reject)
    };
    return q;
};

const baseParams = {
    schoolId: SCHOOL,
    studentId: STUDENT,
    classId: CLASS,
    startDate: new Date('2026-11-01'),
    endDate: new Date('2026-11-30')
};

const attendanceRecord = (day, status, extra = {}) => ({
    date: new Date(`2026-11-${String(day).padStart(2, '0')}T00:00:00.000Z`),
    studentAttendance: [{ student: STUDENT, status }],
    ...extra
});

/* ------------------------------------------------------------------ */
/* R1 — attendance: days, not records; late counts as attended         */
/* ------------------------------------------------------------------ */

test('attendance sample 6 present / 3 tardy / 1 absent reports 90% and late 3', async (t) => {
    const records = [
        ...[1, 2, 3, 4, 5, 6].map((day) => attendanceRecord(day, 'present')),
        ...[7, 8, 9].map((day) => attendanceRecord(day, 'tardy')),
        attendanceRecord(10, 'absent')
    ];
    t.mock.method(Attendance, 'find', () => chain(records));

    const result = await collectAttendance(baseParams);

    assert.equal(result.metrics.attendanceRate, 90);
    assert.equal(result.metrics.tardy, 3, 'late arrivals are reported separately and count as attended');
    assert.equal(result.metrics.absent, 1);
    assert.ok(
        result.facts.some((fact) => /Attendance rate: 90%/.test(fact)),
        `expected a 90% fact, got: ${result.facts.join(' | ')}`
    );
});

test('one student with several period records on a date counts once, worst status wins', async (t) => {
    const records = [
        attendanceRecord(1, 'present'),
        attendanceRecord(1, 'absent'),
        attendanceRecord(2, 'present'),
        attendanceRecord(3, 'present'),
        attendanceRecord(4, 'tardy'),
        attendanceRecord(5, 'absent_excused')
    ];
    t.mock.method(Attendance, 'find', () => chain(records));

    const result = await collectAttendance(baseParams);

    // Day 1 is absent (worst status), day 5 is an excused absence and leaves
    // the rate denominator. 2 present + 1 late over 4 countable days = 75%.
    assert.equal(result.metrics.totalDays, 5);
    assert.equal(result.metrics.excused, 1);
    assert.equal(result.metrics.attendanceRate, 75);
});

/* ------------------------------------------------------------------ */
/* R2 — spelling accuracy excludes skipped words                       */
/* ------------------------------------------------------------------ */

test('spelling 14 correct / 3 incorrect / 3 skipped reports 82%, skipped 3', async (t) => {
    const attempt = (correct, extra = {}) => ({
        wordId: `w${Math.random()}`,
        wordSnapshot: 'word',
        grade: 'G5',
        week: 10,
        category: 'core',
        correct,
        skipped: !correct,
        ...extra
    });
    const attempts = [
        ...Array.from({ length: 14 }, () => attempt(true, { skipped: false })),
        ...Array.from({ length: 3 }, () => attempt(false, { skipped: false })),
        ...Array.from({ length: 3 }, () => attempt(false, { skipped: true }))
    ];
    t.mock.method(SpellingSession, 'find', () => chain([
        { status: 'completed', startedAt: new Date('2026-11-05'), attempts }
    ]));
    t.mock.method(SpellingRetestItem, 'find', () => chain([
        { status: 'pending', createdAt: new Date('2025-03-01') },
        { status: 'pending', createdAt: new Date('2026-11-06') },
        { status: 'resolved', createdAt: new Date('2025-04-01'), resolvedAt: new Date('2026-11-07') }
    ]));

    const result = await collectSpelling(baseParams);

    assert.equal(result.metrics.accuracy, 82);
    assert.equal(result.metrics.skippedCount, 3);
    assert.ok(resolvedRetestCount(result) === 1, 'a retest resolved inside the window counts');
    assert.equal(result.metrics.pendingRetests, 1, 'a retest created in 2025 is outside the window');
});

const resolvedRetestCount = (result) => result.metrics.resolvedRetests;

/* ------------------------------------------------------------------ */
/* R3 — overall average equals the gradebook screen's rule             */
/* ------------------------------------------------------------------ */

test('grades 9/10, 30/100, 4/5, 18/20 report the gradebook figure (72.5), not a pooled 45%', async (t) => {
    const rows = [
        { marks: 9, maxMarks: 10, subject: { _id: 's1', name: 'English' }, date: new Date('2026-11-02') },
        { marks: 30, maxMarks: 100, subject: { _id: 's2', name: 'Math' }, date: new Date('2026-11-03') },
        { marks: 4, maxMarks: 5, subject: { _id: 's2', name: 'Math' }, date: new Date('2026-11-04') },
        { marks: 18, maxMarks: 20, subject: { _id: 's1', name: 'English' }, date: new Date('2026-11-05') }
    ];
    t.mock.method(gradeService, 'getStudentGradesByDateRange', async () => rows);

    const result = await collectGrades(baseParams);

    assert.equal(result.metrics.average, 72.5);
    assert.ok(
        result.facts.some((fact) => /Overall average: 72\.5%/.test(fact)),
        `expected the gradebook figure, got: ${result.facts.join(' | ')}`
    );
    assert.equal(result.rows.length, 4, 'the collector returns its rows so the controller does not query twice');
});

test('the report average and the gradebook screen share one rule', () => {
    const rows = [
        { marks: 9, maxMarks: 10 },
        { marks: 30, maxMarks: 100 },
        { marks: 4, maxMarks: 5 },
        { marks: 18, maxMarks: 20 }
    ];
    const displayed = processGradebookData({
        students: [{ _id: STUDENT }],
        grades: rows.map((row) => ({ ...row, student: { _id: STUDENT }, category: 'classwork' }))
    });
    assert.equal(getStudentOverallAverage(displayed.data[STUDENT]), '72.5');
});

/* ------------------------------------------------------------------ */
/* R4 — live lessons: class required; 0 responses is real data         */
/* ------------------------------------------------------------------ */

test('live lessons without a class fail with an actionable message', async (t) => {
    t.mock.method(LiveSession, 'find', () => chain([
        { _id: '111111111111111111111111', startedAt: new Date('2026-11-05') }
    ]));
    t.mock.method(LiveResponse, 'find', () => chain([]));

    await assert.rejects(
        () => collectLiveLessons({ ...baseParams, classId: null }),
        /class/i
    );

    const pack = await buildEvidencePack({
        ...baseParams,
        classId: null,
        sources: ['liveLessons']
    });
    assert.deepEqual(pack.failedSources, ['liveLessons']);
    assert.match(pack.results.liveLessons.error, /class/i);
});

test('four sessions and zero responses is "answered in 0 of 4", not "no data"', async (t) => {
    t.mock.method(LiveSession, 'find', () => chain(
        [1, 2, 3, 4].map((day) => ({ _id: String(day).repeat(24), startedAt: new Date(`2026-11-0${day}`) }))
    ));
    t.mock.method(LiveResponse, 'find', () => chain([]));

    const result = await collectLiveLessons(baseParams);

    assert.equal(result.available, true);
    assert.equal(result.metrics.participationRate, 0);
    assert.ok(
        result.facts.some((fact) => /Answered questions in 0 of 4/.test(fact)),
        `expected "answered in 0 of 4", got: ${result.facts.join(' | ')}`
    );
    assert.ok(
        !result.facts.some((fact) => /attended/i.test(fact)),
        'live lesson evidence must never say "attended"'
    );
});

/* ------------------------------------------------------------------ */
/* R5 — standards: undated entries stay out of the period average      */
/* ------------------------------------------------------------------ */

test('an undated 10% standards answer is excluded from the 70% period average', async () => {
    const answer = (percent, scale4, date) => ({
        studentId: STUDENT,
        standardId: STANDARD,
        percent,
        scale4,
        date,
        scoredPoints: 1,
        sourceType: 'standards_test',
        sourceId: 'source-1'
    });
    const collector = createStandardsCollector({
        standardsLoader: async () => [{ _id: STANDARD, code: 'S1', name: 'Standard 1', subject: SUBJECT, masteryThreshold: 80 }],
        subjectResolver: async () => [SUBJECT],
        subjectNameLoader: async () => [{ _id: SUBJECT, name: 'Reading' }],
        evidenceLoader: async () => ({
            rows: [
                answer(80, 4, new Date('2026-11-04')),
                answer(60, 3, new Date('2026-11-06')),
                answer(10, 1, null)
            ]
        }),
        policyLoader: async () => ({})
    });

    const result = await collector.collect({ ...baseParams, academicYear: '2026-2027' });

    assert.equal(result.metrics.overallPct, 70);
    assert.equal(result.metrics.undatedEntries, 1);
    assert.ok(
        result.facts.some((fact) => /undated/i.test(fact)),
        `the excluded entry must be stated, got: ${result.facts.join(' | ')}`
    );
});

/* ------------------------------------------------------------------ */
/* R6 — behavior: positives are not incidents                          */
/* ------------------------------------------------------------------ */

test('one positive plus one disruption reports 1 incident and 1 positive', async (t) => {
    t.mock.method(StudentBehavior, 'aggregate', async () => [
        {
            incidentDate: new Date('2026-11-02'),
            incidentType: 'positive',
            category: 'kindness',
            severity: 'low',
            status: 'logged'
        },
        {
            incidentDate: new Date('2026-11-03'),
            incidentType: 'minor_infraction',
            category: 'disruptive',
            severity: 'low',
            status: 'logged'
        }
    ]);

    const result = await collectBehavior(baseParams);

    assert.equal(result.metrics.totalPositives, 1);
    assert.equal(result.metrics.totalIncidents, 1);
    const topTypes = result.facts.find((fact) => /Top behavior types/.test(fact)) || '';
    assert.match(topTypes, /disruptive/);
    assert.doesNotMatch(topTypes, /kindness/);
});

/* ------------------------------------------------------------------ */
/* G1 — homework reads live assignments, not the legacy module         */
/* ------------------------------------------------------------------ */

const assignment = (overrides = {}) => ({
    _id: 'c'.repeat(24),
    title: 'Fractions practice',
    dueDate: new Date('2026-11-10'),
    maxMarks: 10,
    scope: 'class',
    status: 'published',
    ...overrides
});

const mockLiveAssignmentSources = (t, { assignments = [], grades = [], submissions = [], projects = [] }) => {
    t.mock.method(Assignment, 'find', () => chain(assignments));
    t.mock.method(Grade, 'find', () => chain(grades));
    t.mock.method(GoogleFormSubmission, 'find', () => chain(submissions));
    t.mock.method(StandardsGradebookEntry, 'find', () => chain([]));
    t.mock.method(WritingProject, 'find', () => chain(projects));
    t.mock.method(HomeworkAssignment, 'find', () => chain([]));
    t.mock.method(HomeworkSubmission, 'find', () => chain([]));
};

test('homework completion comes from live assignment Grade rows', async (t) => {
    const done = assignment();
    const missed = assignment({ _id: 'd'.repeat(24), title: 'Reading log', dueDate: new Date('2026-11-15') });
    mockLiveAssignmentSources(t, {
        assignments: [done, missed],
        grades: [{ assignment: done._id, student: STUDENT, marks: 9, maxMarks: 10 }]
    });

    const result = await collectHomework(baseParams);

    assert.equal(result.available, true);
    assert.equal(result.metrics.totalAssignments, 2);
    assert.equal(result.metrics.completionRate, 50);
});

test('an excused live assignment leaves the completion denominator', async (t) => {
    mockLiveAssignmentSources(t, {
        assignments: [assignment({ excusedStudentIds: [STUDENT] })]
    });

    const result = await collectHomework(baseParams);

    assert.equal(result.metrics.excused, 1);
    assert.equal(result.metrics.completionRate, null);
});

test('a Google Form submission is live homework evidence, and late stays late', async (t) => {
    const formAssignment = assignment({ _id: 'e'.repeat(24), title: 'Reading form' });
    mockLiveAssignmentSources(t, {
        assignments: [formAssignment],
        submissions: [{ assignment: formAssignment._id, student: STUDENT, status: 'late' }]
    });

    const result = await collectHomework(baseParams);

    assert.equal(result.metrics.late, 1);
    assert.equal(result.metrics.completionRate, 100);
});

test('assignments for another class or another selected student are not counted', async (t) => {
    mockLiveAssignmentSources(t, {
        assignments: [
            assignment({ class: '1'.repeat(24) }),
            assignment({ _id: 'd'.repeat(24), scope: 'selected_students', studentIds: [OTHER_STUDENT] })
        ]
    });

    const result = await collectHomework(baseParams);

    assert.equal(result.available, false);
});
