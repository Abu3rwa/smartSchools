import assert from 'node:assert/strict';
import test from 'node:test';

import {
    academicExcellenceLink,
    classLevels,
    countUncovered,
    filterByClass,
    listClassFilters,
    prepareNextClass,
    rowsOfClass,
    selectCheckIns,
    selectDoNext,
    selectRounds,
    splitClassLevels,
    studentNeeds,
    summarizeSupport,
    lowestStandards
} from './improvementModel.js';

const student = (id) => ({ id, name: `Student ${id}` });

const summary = (standardId, notYetStudentIds, overrides = {}) => ({
    standardId,
    met: 5,
    exceeds: 1,
    approaching: 2,
    notYet: notYetStudentIds.length,
    insufficient: 0,
    noEvidence: 0,
    decision: 'small_group',
    notYetStudentIds,
    missedQuestion: null,
    ...overrides
});

const cycle = (overrides = {}) => ({
    id: 'round-1',
    standardId: 'a',
    decision: 'small_group',
    status: 'open',
    studentIds: ['s1', 's2', 's3'],
    actionTypes: ['practice'],
    baselineNotYet: 3,
    remindedStudentIds: [],
    praisedStudentIds: [],
    createdAt: '2026-12-20',
    outcomes: {
        readyToClose: false,
        counts: { supported: 3, metAfterSupport: 1, practiceNotDone: 1 },
        students: [
            { studentId: 's1', outcome: 'practice_not_done', level: 'not_yet' },
            { studentId: 's2', outcome: 'no_new_evidence', level: 'not_yet' },
            { studentId: 's3', outcome: 'met_after_support', level: 'met' }
        ]
    },
    ...overrides
});

const classEntry = (overrides = {}) => ({
    classId: 'c1',
    className: '5-R',
    subjectId: 'eng',
    subjectName: 'English',
    unitKey: 'u1',
    unitTitle: 'Unit 1',
    status: 'ready',
    standards: [
        { id: 'a', code: 'A', name: 'Main idea', isPriority: true },
        { id: 'b', code: 'B', name: 'Verb tenses', isPriority: false }
    ],
    standardSummaries: [summary('a', ['s1', 's2']), summary('b', ['s1'])],
    students: ['s1', 's2', 's3', 's4'].map(student),
    cycles: [],
    ...overrides
});

const failedEntry = { classId: 'c9', className: '9-X', subjectId: 'eng', status: 'failed' };

test('do next puts the most students first, across classes', () => {
    const other = classEntry({ classId: 'c2', className: '5-B', standardSummaries: [summary('a', ['s1', 's2', 's3', 's4'])] });
    const items = selectDoNext([classEntry(), other, failedEntry]);
    assert.deepEqual(items.map((item) => [item.entry.className, item.title, item.notYet]), [
        ['5-B', 'Main idea', 4], ['5-R', 'Main idea', 2], ['5-R', 'Verb tenses', 1]
    ]);
});

test('do next leaves out standards already in support or decided', () => {
    const running = classEntry({ cycles: [cycle(), cycle({ id: 'r2', standardId: 'b', status: 'closed', decision: 'move_on', studentIds: [] })] });
    assert.deepEqual(selectDoNext([running]), []);
});

test('do next keeps a standard whose plan was saved but never sent', () => {
    const planned = classEntry({ cycles: [cycle({ actionTypes: [], decision: 'small_group' })] });
    const [item] = selectDoNext([planned]);
    assert.deepEqual([item.title, item.plan, item.studentIds], ['Main idea', 'small_group', ['s1', 's2']]);
    assert.deepEqual(summarizeSupport([planned]).rounds, []);
    assert.equal(selectCheckIns([planned])[0].kind, 'support');
});

test('do next brings a standard back for the students the re-check did not help', () => {
    const outcomes = {
        ...cycle().outcomes,
        students: [
            { studentId: 's1', outcome: 'still_not_yet', level: 'not_yet', recheckSubmitted: true },
            { studentId: 's2', outcome: 'practice_not_done', level: 'not_yet', recheckSubmitted: false }
        ]
    };
    const [item] = selectDoNext([classEntry({
        standardSummaries: [summary('a', ['s1', 's2'])],
        cycles: [cycle({ outcomes, studentIds: ['s1', 's2'], actionTypes: ['practice', 'recheck'] })]
    })]);
    assert.deepEqual([item.title, item.again, item.studentIds, item.notYet], ['Main idea', true, ['s1'], 1]);
});

test('a running round names the students who joined the not-yet group later', () => {
    const entry = classEntry({ standardSummaries: [summary('a', ['s1', 's2', 's4'])], cycles: [cycle()] });
    assert.deepEqual(summarizeSupport([entry]).rounds[0].uncovered, ['s4']);
});

test('the rounds list shows each student before and now, and finished rounds after open ones', () => {
    const entry = classEntry({
        cycles: [
            cycle({ id: 'done', status: 'closed', outcomes: null, createdAt: '2026-12-21' }),
            cycle(),
            cycle({ id: 'plan', actionTypes: [] }),
            cycle({ id: 'undone', status: 'undone' })
        ]
    });
    const rounds = selectRounds([entry, failedEntry]);
    assert.deepEqual(rounds.map((round) => round.id), ['round-1', 'done']);
    assert.deepEqual(rounds[0].students.map((row) => [row.name, row.outcome]), [
        ['Student s1', 'practice_not_done'], ['Student s2', 'no_new_evidence'], ['Student s3', 'met_after_support']
    ]);
    assert.deepEqual(rounds[1].students.map((row) => row.outcome), ['', '', '']);
});

test('one student shows every not-yet standard in the class, and which already have help', () => {
    const entry = classEntry({ cycles: [cycle({ studentIds: ['s1'] })] });
    assert.deepEqual(studentNeeds(entry, 's1').map((row) => [row.title, row.inSupport]), [
        ['Verb tenses', false], ['Main idea', true]
    ]);
    assert.deepEqual(studentNeeds(entry, 's3'), []);
});

test('do next explains the missed question with the usual wrong answer in words', () => {
    const missedQuestion = {
        text: 'Mostly about?', missed: 4, answered: 5, group: 'not_yet',
        commonWrongOption: 'B', options: [{ label: 'A', text: 'The idea' }, { label: 'B', text: 'A detail' }]
    };
    const [item] = selectDoNext([classEntry({ standardSummaries: [summary('a', ['s1'], { missedQuestion })] })]);
    assert.equal(item.question.commonWrongAnswer, 'A detail');
});

test('check in lists each student once with the right next step', () => {
    const entry = classEntry({
        cycles: [cycle()],
        standardSummaries: [summary('a', ['s1', 's2', 's4']), summary('b', ['s4'])]
    });
    const items = selectCheckIns([entry, failedEntry]);
    assert.deepEqual(items.map((item) => [item.studentId, item.kind]), [
        ['s4', 'support'], ['s1', 'remind'], ['s2', 'recheck'], ['s3', 'praise']
    ]);
    assert.equal(items[0].count, 2);
    assert.equal(items[1].cycleId, 'round-1');
});

test('check in lists a student behind on one standard, below those behind on more, across classes', () => {
    const one = classEntry({ standardSummaries: [summary('a', ['s1'])] });
    const two = classEntry({ classId: 'c2', standardSummaries: [summary('a', ['s2']), summary('b', ['s2'])] });
    assert.deepEqual(selectCheckIns([one, two]).map((item) => [item.studentId, item.kind, item.count]), [
        ['s2', 'support', 2], ['s1', 'support', 1]
    ]);
});

test('students already messaged are not suggested again', () => {
    const entry = classEntry({ cycles: [cycle({ remindedStudentIds: ['s1'], praisedStudentIds: ['s3'] })] });
    assert.deepEqual(selectCheckIns([entry]).map((item) => item.studentId), ['s2']);
});

test('a reminder waits until the day before the practice is due', () => {
    const inDays = (days) => new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
    const reminders = (overrides) => {
        const entry = classEntry({ cycles: [cycle({ createdAt: inDays(0), ...overrides })] });
        return selectCheckIns([entry]).filter((item) => item.kind === 'remind').length;
    };
    assert.equal(reminders({ practiceDueAt: inDays(7) }), 0);
    assert.equal(reminders({ practiceDueAt: inDays(0.5) }), 1);
    assert.equal(reminders({ practiceDueAt: inDays(-2) }), 1);
    assert.equal(reminders({}), 0);
    assert.equal(reminders({ createdAt: inDays(-2) }), 1);
});

test('support totals and rounds come from the recorded outcomes', () => {
    const { rounds, supported, met } = summarizeSupport([classEntry({ cycles: [cycle()] })]);
    assert.deepEqual([supported, met], [3, 1]);
    assert.deepEqual([rounds[0].title, rounds[0].before, rounds[0].now, rounds[0].status], ['Main idea', 3, 2, 'practice_sent']);
});

test('a round status follows its last step, and unknown outcomes are not shown as zero', () => {
    const statusOf = (overrides) => summarizeSupport([classEntry({ cycles: [cycle(overrides)] })]).rounds[0];
    const done = { ...cycle().outcomes, counts: { supported: 3, metAfterSupport: 1, practiceNotDone: 0 } };
    const students = (...outcomes) => outcomes.map((outcome, index) => ({ studentId: `s${index}`, outcome, level: 'not_yet' }));
    const both = ['practice', 'recheck'];
    assert.equal(statusOf({ outcomes: cycle().outcomes, actionTypes: both }).status, 'practice_sent');
    assert.equal(statusOf({ outcomes: done }).status, 'practice_done');
    assert.equal(statusOf({ outcomes: done, actionTypes: both }).status, 'check_open');
    assert.equal(statusOf({
        outcomes: { ...done, students: students('still_not_yet', 'met_after_support') }, actionTypes: both
    }).status, 'result_in');
    assert.equal(statusOf({ outcomes: done, actionTypes: ['reteach_lesson'] }).status, 'started');
    assert.equal(statusOf({ outcomes: { ...done, readyToClose: true } }).status, 'ready_to_close');
    assert.deepEqual([statusOf({ outcomes: null }).status, statusOf({ outcomes: null }).now], ['unknown', null]);
});

test('class levels come from the report card picture, not from practice results', () => {
    const report = { levels: { beginning: 4, developing: 22, meets: 24, exceeds: 2 }, scored: 52 };
    assert.deepEqual(classLevels(classEntry({ report })), {
        levels: { beginning: 4, developing: 22, meets: 24, exceeds: 2 }, scored: 52, therePercent: 50
    });
});

test('a class without a report card picture has no levels', () => {
    assert.deepEqual(classLevels(classEntry()), {
        levels: { beginning: 0, developing: 0, meets: 0, exceeds: 0 }, scored: 0, therePercent: 0
    });
});

const reportOf = (beginning, developing, meets, exceeds) => ({
    levels: { beginning, developing, meets, exceeds }, scored: beginning + developing + meets + exceeds
});

const social = classEntry({ subjectId: 'soc', subjectName: 'Social Studies', status: 'no_results', report: reportOf(0, 0, 0, 0) });

test('class level: one subject with levels stands apart from those without results', () => {
    const english = classEntry({ report: reportOf(4, 22, 24, 2) });
    const { withLevels, withoutResults, failed } = splitClassLevels([social, english]);
    assert.deepEqual(withLevels.map((item) => [item.entry.subjectId, item.scored, item.therePercent]), [['eng', 52, 50]]);
    assert.deepEqual(withoutResults.map((entry) => entry.subjectId), ['soc']);
    assert.deepEqual(failed, []);
});

test('class level: each class and subject keeps its own percent', () => {
    const { withLevels } = splitClassLevels([
        classEntry({ report: reportOf(1, 1, 1, 1) }),
        classEntry({ subjectId: 'sci', report: reportOf(0, 1, 2, 1) }),
        classEntry({ classId: 'c2', report: reportOf(9, 1, 0, 0) })
    ]);
    assert.deepEqual(withLevels.map((item) => item.therePercent), [50, 75, 0]);
});

test('class level: no levels at all leaves only the classes without results', () => {
    const { withLevels, withoutResults } = splitClassLevels([classEntry(), social]);
    assert.deepEqual(withLevels, []);
    assert.equal(withoutResults.length, 2);
});

test('class level: a class that failed to load is not shown as a class without results', () => {
    const { withLevels, withoutResults, failed } = splitClassLevels([classEntry({ report: reportOf(0, 0, 3, 0) }), failedEntry]);
    assert.equal(withLevels.length, 1);
    assert.deepEqual(withoutResults, []);
    assert.deepEqual(failed, [failedEntry]);
});

test('class level: the lowest standard comes first, on its share of Meets and Exceeds', () => {
    const standard = (id, beginning, developing, meets, exceeds) => ({ id, code: id, name: id, ...reportOf(beginning, developing, meets, exceeds) });
    const rows = lowestStandards([standard('a', 0, 1, 3, 0), standard('b', 1, 0, 0, 0), standard('c', 4, 0, 0, 0), standard('d', 1, 1, 0, 1)]);
    assert.deepEqual(rows.map(({ id, there, scored, percent }) => [id, there, scored, percent]), [
        ['c', 0, 4, 0], ['b', 0, 1, 0], ['d', 1, 3, 33], ['a', 3, 4, 75]
    ]);
    assert.deepEqual(lowestStandards(), []);
});

test('class level: its link opens the same period and view, and other links stay as they were', () => {
    const entry = { classId: 'c1', subjectId: 'eng' };
    assert.equal(academicExcellenceLink({ entry }), '/portal/teacher-academic-excellence?classId=c1&subjectId=eng');
    assert.equal(academicExcellenceLink({ entry, standardId: 'd1', period: 'semester_1', view: 'reported' }),
        '/portal/teacher-academic-excellence?classId=c1&subjectId=eng&standardId=d1&period=semester_1&view=reported');
});

test('students who need more help are counted once across the running rounds', () => {
    assert.equal(countUncovered([{ uncovered: ['s1', 's2'] }, { uncovered: ['s2', 's3'] }, { uncovered: [] }]), 3);
    assert.equal(countUncovered([]), 0);
});

test('the next class follows the class filter', () => {
    const rows = [{ class: { _id: 'c1' } }, { class: { _id: 'c2' } }, { class: null }];
    assert.deepEqual(rowsOfClass(rows, 'c2'), [rows[1]]);
    assert.deepEqual(rowsOfClass(rows, 'c3'), []);
    assert.equal(rowsOfClass(rows, ''), rows);
});

test('next class matches the timetable period by class and subject', () => {
    const classes = [classEntry({ cycles: [cycle({ standardId: 'b' })] })];
    const row = (classId, subjectId) => ({ class: { _id: classId }, subject: { _id: subjectId } });
    assert.equal(prepareNextClass(classes, row('c1', 'math')), null);
    assert.equal(prepareNextClass(classes, null), null);

    const prep = prepareNextClass(classes, row('c1', 'eng'));
    assert.deepEqual(prep.students.map((item) => item.studentId), ['s1']);
    assert.deepEqual(prep.practice, { given: 3, waiting: 1 });
    assert.deepEqual(prep.reminders, [{ cycleId: 'round-1', studentIds: ['s1'] }]);
    assert.deepEqual(prep.group.studentIds, ['s1', 's2']);
});

test('next class without results or without a unit offers no group', () => {
    const row = { class: { _id: 'c1' }, subject: { _id: 'eng' } };
    assert.equal(prepareNextClass([classEntry({ status: 'no_results' })], row).group, null);
    assert.equal(prepareNextClass([classEntry({ unitKey: '' })], row).group, null);
});

test('class filters name each class once and narrow the list', () => {
    const classes = [classEntry(), classEntry({ subjectId: 'sci' }), failedEntry];
    assert.deepEqual(listClassFilters(classes), [{ id: 'c1', name: '5-R' }, { id: 'c9', name: '9-X' }]);
    assert.equal(filterByClass(classes, 'c1').length, 2);
    assert.equal(filterByClass(classes, '').length, 3);
});

test('links open the exact unit, standard and student', () => {
    assert.equal(
        academicExcellenceLink({ entry: classEntry(), standardId: 'a', studentId: 's1' }),
        '/portal/teacher-academic-excellence?classId=c1&subjectId=eng&unitKey=u1&standardId=a&studentId=s1'
    );
});
