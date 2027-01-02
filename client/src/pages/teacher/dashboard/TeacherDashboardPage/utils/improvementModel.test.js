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
    quizTarget,
    splitClassLevels,
    studentNeeds,
    studentTarget,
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
        counts: { supported: 3, done: 1, practiceNotDone: 1 },
        students: [
            { studentId: 's1', step: 'practice_sent', level: 'not_yet', hadHelp: false },
            { studentId: 's2', step: 'ready_for_quiz', level: 'not_yet', hadHelp: true },
            { studentId: 's3', step: 'done', level: 'met', hadHelp: true, quiz: { sourceId: 'q1', percent: 90 } }
        ]
    },
    ...overrides
});

/** A round whose students are at these steps: { s1: 'done', s2: 'quiz_sent' }. */
const atSteps = (steps, overrides = {}) => cycle({
    studentIds: Object.keys(steps),
    outcomes: {
        readyToClose: Object.values(steps).every((step) => step === 'done'),
        counts: { supported: Object.keys(steps).length, done: Object.values(steps).filter((step) => step === 'done').length },
        students: Object.entries(steps).map(([studentId, step]) => ({
            studentId, step, level: step === 'done' ? 'met' : 'not_yet', hadHelp: !['practice_sent', 'not_ready'].includes(step), quiz: null
        }))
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

test('do next brings a standard back for the students who did not pass the quiz', () => {
    const [item] = selectDoNext([classEntry({
        standardSummaries: [summary('a', ['s1', 's2'])],
        cycles: [atSteps({ s1: 'quiz_not_passed', s2: 'practice_sent' })]
    })]);
    assert.deepEqual([item.title, item.again, item.studentIds, item.notYet], ['Main idea', 1, ['s1'], 1]);
});

test('a running round names the students who joined the not-yet group later', () => {
    const entry = classEntry({ standardSummaries: [summary('a', ['s1', 's2', 's4'])], cycles: [cycle()] });
    assert.deepEqual(summarizeSupport([entry]).rounds[0].uncovered, ['s4']);
});

test('the rounds list shows each student before and now, and finished rounds after open ones', () => {
    const entry = classEntry({
        cycles: [
            cycle({ id: 'old', status: 'closed', outcomes: null, createdAt: '2026-12-21' }),
            cycle(),
            cycle({ id: 'plan', actionTypes: [] }),
            cycle({ id: 'undone', status: 'undone' })
        ]
    });
    const rounds = selectRounds([entry, failedEntry]);
    assert.deepEqual(rounds.map((round) => round.id), ['round-1', 'old']);
    assert.deepEqual(rounds[0].students.map((row) => [row.name, row.step, row.percent]), [
        ['Student s1', 'practice_sent', null], ['Student s2', 'ready_for_quiz', null], ['Student s3', 'done', 90]
    ]);
    // A round from before the new records still shows its students, without a step.
    assert.deepEqual([rounds[1].status, rounds[1].students.map((row) => row.step)], ['closed', [null, null, null]]);
});

test('a closed round says who closed it and keeps each score; one press closes a round where everyone is done', () => {
    const [ready, passed, ended] = selectRounds([classEntry({
        cycles: [
            atSteps({ s1: 'done' }, { id: 'ready' }),
            cycle({ id: 'passed', status: 'closed', closedReason: 'passed', outcomes: null, studentIds: ['s2'], completed: [{ studentId: 's2', at: '2026-12-20', percent: 85 }] }),
            cycle({ id: 'ended', status: 'closed', closedReason: 'ended_by_teacher', outcomes: null, studentIds: ['s1'], createdAt: '2026-12-01' })
        ]
    })]);
    assert.deepEqual([ready.status, ready.canClose], ['ready_to_close', true]);
    assert.deepEqual([passed.status, passed.canClose, passed.students[0].step, passed.students[0].percent], ['passed', false, 'done', 85]);
    assert.deepEqual([ended.status, ended.canClose], ['ended_by_teacher', false]);
    assert.equal(selectRounds([classEntry({ cycles: [cycle()] })])[0].canClose, false);
});

test('one student: the skill that needs help again comes first, with the last note and the round it is in', () => {
    const round = atSteps({ s1: 'not_ready' }, { decision: 'individual', actionTypes: ['in_person'] });
    round.outcomes.students[0].lastInPerson = { result: 'not_yet', note: 'Mixes topic and idea', at: '2026-12-29' };
    const entry = classEntry({ cycles: [round] });
    assert.deepEqual(studentNeeds(entry, 's1').map((row) => [row.title, row.again, row.inSupport, row.note, row.roundId]), [
        ['Main idea', true, false, 'Mixes topic and idea', 'round-1'], ['Verb tenses', false, false, '', '']
    ]);
    const target = studentTarget({ entry, studentId: 's1', standardId: 'b' }, 2026);
    assert.deepEqual([target.student.name, target.startWith], ['Student s1', 'b']);
});

test('the report quiz window lists who may take it now, with the ready ones ticked', () => {
    const entry = classEntry({ cycles: [atSteps({ s1: 'practice_sent', s2: 'ready_for_quiz', s3: 'quiz_not_passed', s4: 'quiz_sent' })] });
    const target = quizTarget({ entry, cycleId: 'round-1' }, 2026);
    assert.deepEqual([target.roundId, target.title, target.scope.standardId], ['round-1', 'Main idea', 'a']);
    assert.deepEqual(target.students.map((row) => [row.id, row.ticked]), [['s2', true], ['s3', false]]);
});

test('a student helped by a lesson is offered the report quiz on the dashboard too', () => {
    const entry = classEntry({ standardSummaries: [summary('a', [])], cycles: [atSteps({ s1: 'helped' })] });
    assert.deepEqual(selectCheckIns([entry]).map((item) => [item.studentId, item.kind]), [['s1', 'report_quiz']]);
    assert.deepEqual(quizTarget({ entry, cycleId: 'round-1' }, 2026).students.map((row) => [row.id, row.ticked]), [['s1', true]]);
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
        ['s2', 'report_quiz'], ['s4', 'support'], ['s1', 'remind'], ['s3', 'praise']
    ]);
    assert.equal(items[1].count, 2);
    assert.equal(items[2].cycleId, 'round-1');
});

test('each step gives one reason and one button, and a sent quiz waits quietly until it is late', () => {
    const kinds = (steps, overrides) => selectCheckIns([classEntry({ standardSummaries: [summary('a', [])], cycles: [atSteps(steps, overrides)] })])
        .map((item) => [item.studentId, item.kind]);
    assert.deepEqual(kinds({ s1: 'quiz_not_passed', s2: 'not_ready', s3: 'waiting_for_marking', s4: 'ready_for_quiz' }), [
        ['s1', 'help_again'], ['s2', 'more_help'], ['s4', 'report_quiz'], ['s3', 'mark']
    ]);
    const today = { createdAt: new Date().toISOString() };
    assert.deepEqual(kinds({ s1: 'quiz_sent', s2: 'practice_sent' }, today), []);
    assert.deepEqual(kinds({ s1: 'quiz_sent' }), [['s1', 'remind_quiz']]);
    assert.deepEqual(kinds({ s1: 'quiz_sent' }, { quizRemindedStudentIds: ['s1'] }), []);
});

test('a student who passed is praised after the round closed, and comes back when a later result is weak', () => {
    const closed = (at) => cycle({
        status: 'closed', closedReason: 'passed', outcomes: null, studentIds: ['s1'], completed: [{ studentId: 's1', at, percent: 90 }]
    });
    const kinds = (round, notYet) => selectCheckIns([classEntry({ standardSummaries: [summary('a', notYet)], cycles: [round] })]).map((item) => item.kind);
    const now = new Date().toISOString();
    assert.deepEqual(kinds(closed(now), []), ['praise']);
    assert.deepEqual(kinds(closed('2026-01-10'), []), []);
    assert.deepEqual(kinds(closed(now), ['s1']), ['support']);
    // The same while the round is still open for the others.
    assert.deepEqual(kinds(atSteps({ s1: 'done' }), ['s1']), ['support']);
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
    assert.deepEqual([rounds[0].title, rounds[0].before, rounds[0].now, rounds[0].status], ['Main idea', 3, 2, 'ready_for_quiz']);
});

test('a round status follows its last step, and unknown outcomes are not shown as zero', () => {
    const roundOf = (round) => summarizeSupport([classEntry({ cycles: [round] })]).rounds[0];
    const statusOf = (steps) => roundOf(atSteps(steps)).status;
    assert.equal(statusOf({ s1: 'practice_sent', s2: 'quiz_sent' }), 'practice_sent');
    assert.equal(statusOf({ s1: 'practice_sent', s2: 'ready_for_quiz' }), 'ready_for_quiz');
    assert.equal(statusOf({ s1: 'quiz_sent', s2: 'done' }), 'quiz_open');
    assert.equal(statusOf({ s1: 'waiting_for_marking', s2: 'ready_for_quiz' }), 'marking');
    assert.equal(statusOf({ s1: 'quiz_not_passed', s2: 'done' }), 'more_help');
    assert.equal(statusOf({ s1: 'helped' }), 'started');
    assert.equal(statusOf({ s1: 'done' }), 'ready_to_close');
    const unknown = roundOf(cycle({ outcomes: null }));
    assert.deepEqual([unknown.status, unknown.now], ['unknown', null]);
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
