import assert from 'node:assert/strict';
import test from 'node:test';

import { createTeacherSummaryService } from '../services/curriculumLoop/teacherSummaryService.js';
import { createTeacherSummaryCache } from '../services/curriculumLoop/teacherSummaryCache.js';
import { createTtlCache } from '../utils/ttlCache.js';

const YEAR = '2026-2027';

const chain = (value) => {
    const query = { select: () => query, lean: async () => value };
    return query;
};

const request = (overrides = {}) => ({
    schoolId: 'school-1',
    school: {},
    user: { _id: 'user-1', role: 'teacher' },
    ...overrides
});

const standardSummary = (overrides = {}) => ({
    standardId: 'std-1',
    met: 1,
    notYet: 2,
    insufficient: 0,
    noEvidence: 0,
    decision: 'small_group',
    notYetStudentIds: ['s1', 's2'],
    itemAnalysis: [],
    ...overrides
});

const unitResults = (summaries) => ({
    standards: [{ id: 'std-1', code: 'RI.5.2', name: 'Main idea', isPriority: true, masteryThreshold: 80 }],
    students: [{ id: 's1', name: 'Student One', flags: { absences: 4 } }, { id: 's2', name: 'Student Two' }],
    standardSummaries: summaries,
    cells: ['not sent to the dashboard']
});

const openCycle = {
    id: 'cycle-1',
    standardId: 'std-1',
    decision: 'small_group',
    status: 'open',
    studentIds: ['s1', 's2'],
    actions: [{ type: 'practice', refId: 'assignment-1' }],
    baseline: { students: [{ studentId: 's1', level: 'not_yet' }, { studentId: 's2', level: 'no_evidence' }] },
    outcomes: { students: [], counts: { supported: 2 }, readyToClose: false },
    createdAt: '2026-12-20T08:00:00.000Z'
};

const setup = (options = {}) => {
    const queries = {};
    const calls = { unit: [], class: [], cycles: [], grades: [], teacher: 0 };
    const track = (name, value) => ({ find: (query) => { queries[name] = query; return chain(value); } });
    const service = createTeacherSummaryService({
        models: {
            Class: track('class', options.classes || [{ _id: 'class-1', name: 'Grade 5-R' }]),
            Subject: track('subject', options.subjects || [{ _id: 'english', name: 'English' }]),
            Standard: { distinct: async () => options.subjectsWithStandards || ['english'] },
            StandardAssignment: track('practice', options.practice || []),
            Grade: {
                find: (query) => {
                    calls.grades.push(query);
                    if (options.gradesError) throw options.gradesError;
                    return chain(options.grades || []);
                }
            },
            CurriculumMap: track('map', options.maps || [{
                classId: 'class-1',
                subject: 'english',
                currentUnitKey: 'unit-2',
                sections: [{ unitKey: 'unit-1', title: 'First' }, { unitKey: 'unit-2', title: 'Second' }]
            }])
        },
        results: {
            getUnitResults: async (scope) => {
                calls.unit.push(scope);
                return options.unitResults ? options.unitResults(scope) : unitResults([standardSummary()]);
            },
            getClassResults: async (scope) => {
                calls.class.push(scope);
                return unitResults([standardSummary()]);
            }
        },
        cycles: { listCycles: async (scope) => { calls.cycles.push(scope); return { cycles: options.cycles || [] }; } },
        messages: { listRecentRecipients: async () => options.recentRecipients || new Map() },
        cache: options.cache || createTeacherSummaryCache({ store: createTtlCache({ ttlMs: 1000, maxEntries: 5 }) }),
        resolveTeacher: async () => { calls.teacher += 1; return 'teacher' in options ? options.teacher : { _id: 'teacher-1' }; },
        loadAssignments: async () => options.assignments || [{ classId: 'class-1', subjectId: 'english' }],
        resolveYear: (requested) => requested || YEAR,
        log: { warn: () => {} }
    });
    return { service, queries, calls };
};

test('returns the current unit of each class with only what the dashboard draws', async () => {
    const { service, calls } = setup({ cycles: [openCycle], recentRecipients: new Map([['cycle-1:practice_reminder', ['s2']]]) });
    const { academicYear, classes: [entry] } = await service.getSummary({ req: request() });

    assert.equal(academicYear, YEAR);
    assert.equal(entry.status, 'ready');
    assert.deepEqual([entry.className, entry.subjectName, entry.unitKey, entry.unitTitle], ['Grade 5-R', 'English', 'unit-2', 'Second']);
    assert.equal(calls.unit[0].unitKey, 'unit-2');
    assert.equal(calls.cycles[0].unitKey, 'unit-2');
    assert.deepEqual(entry.students[0], { id: 's1', name: 'Student One' });
    assert.equal(entry.cells, undefined);
    assert.equal(entry.cycles[0].baselineNotYet, 1);
    assert.deepEqual(entry.cycles[0].remindedStudentIds, ['s2']);
    assert.deepEqual(entry.cycles[0].praisedStudentIds, []);
});

test('reads classes, subjects and maps inside the school and year only', async () => {
    const { service, queries } = setup();
    await service.getSummary({ req: request() });
    assert.equal(queries.class.school, 'school-1');
    assert.equal(queries.class.academicYear, YEAR);
    assert.equal(queries.subject.school, 'school-1');
    assert.equal(queries.map.school, 'school-1');
});

test('leaves out assignments whose class is not in this school and year', async () => {
    const { service, calls } = setup({
        assignments: [{ classId: 'class-1', subjectId: 'english' }, { classId: 'last-year', subjectId: 'english' }]
    });
    const { classes } = await service.getSummary({ req: request() });
    assert.equal(classes.length, 1);
    assert.equal(calls.unit.length, 1);
});

test('uses the first unit when none is marked current, and all standards without a map', async () => {
    const firstUnit = setup({ maps: [{ classId: 'class-1', subject: 'english', sections: [{ unitKey: 'unit-1', title: 'First' }] }] });
    await firstUnit.service.getSummary({ req: request() });
    assert.equal(firstUnit.calls.unit[0].unitKey, 'unit-1');

    const noMap = setup({ maps: [] });
    const { classes } = await noMap.service.getSummary({ req: request() });
    assert.equal(noMap.calls.class.length, 1);
    assert.equal(noMap.calls.cycles.length, 0);
    assert.deepEqual(classes[0].cycles, []);
});

test('a class nobody has a score in is "no_results"', async () => {
    const { service } = setup({ unitResults: () => unitResults([standardSummary({ met: 0, notYet: 0, noEvidence: 2 })]) });
    const { classes } = await service.getSummary({ req: request() });
    assert.equal(classes[0].status, 'no_results');
});

test('one failing class is marked failed, the others load, and the result is not cached', async () => {
    const options = {
        assignments: [{ classId: 'class-1', subjectId: 'english' }, { classId: 'class-2', subjectId: 'english' }],
        classes: [{ _id: 'class-1', name: 'A' }, { _id: 'class-2', name: 'B' }],
        maps: ['class-1', 'class-2'].map((classId) => ({ classId, subject: 'english', sections: [{ unitKey: 'u', title: 'U' }] })),
        unitResults: ({ classId }) => {
            if (classId === 'class-2') throw new Error('boom');
            return unitResults([standardSummary()]);
        }
    };
    const { service, calls } = setup(options);
    const { classes } = await service.getSummary({ req: request() });
    assert.deepEqual(classes.map((entry) => entry.status), ['ready', 'failed']);

    await service.getSummary({ req: request() });
    assert.equal(calls.teacher, 2);
});

test('repeat visits use the cache, except after a refresh, for another teacher, or another year', async () => {
    const { service, calls } = setup();
    await service.getSummary({ req: request() });
    await service.getSummary({ req: request() });
    assert.equal(calls.teacher, 1);

    await service.getSummary({ req: request(), refresh: true });
    assert.equal(calls.teacher, 2);
    await service.getSummary({ req: request({ user: { _id: 'user-2' } }) });
    assert.equal(calls.teacher, 3);
    await service.getSummary({ req: request({ schoolId: 'school-2' }) });
    assert.equal(calls.teacher, 4);
    await service.getSummary({ req: request(), academicYear: '2025-2026' });
    assert.equal(calls.teacher, 5);
});

test('an account without a teacher profile gets a clear 404', async () => {
    const { service } = setup({ teacher: null });
    await assert.rejects(service.getSummary({ req: request() }), (error) => error.statusCode === 404);
});

test('the missed question comes from the not-yet group, with the usual wrong answer', async () => {
    const itemAnalysis = [{
        questionKey: 'q1', sourceId: 'quiz-1', questionText: 'Q', answers: 9, incorrect: 5,
        mostChosenWrong: { chosenOption: 'B', count: 4 }, options: [{ label: 'B', text: 'A detail' }]
    }];
    const mostMissed = [{ questionKey: 'q1', sourceId: 'quiz-1', questionText: 'Mostly about?', missed: 4, answered: 5 }];
    const { service } = setup({ unitResults: () => unitResults([standardSummary({ itemAnalysis, mostMissed })]) });
    const { classes: [entry] } = await service.getSummary({ req: request() });
    assert.deepEqual(entry.standardSummaries[0].missedQuestion, {
        text: 'Mostly about?', missed: 4, answered: 5, group: 'not_yet',
        commonWrongOption: 'B', options: [{ label: 'B', text: 'A detail' }]
    });
});

test('an open round says when its practice is due, read inside the school', async () => {
    const dueDate = new Date('2026-12-30T00:00:00Z');
    const { service, queries } = setup({ cycles: [openCycle], practice: [{ _id: 'assignment-1', dueDate }] });
    const { classes: [entry] } = await service.getSummary({ req: request() });
    assert.equal(entry.cycles[0].practiceDueAt, dueDate);
    assert.deepEqual(queries.practice, { _id: { $in: ['assignment-1'] }, school: 'school-1' });
});

test('a closed round says why it closed and who passed, and a late quiz is reminded once', async () => {
    const completed = [{ studentId: 's1', at: '2026-12-29T08:00:00.000Z', percent: 90 }];
    const { service } = setup({
        cycles: [{ ...openCycle, status: 'closed', closedReason: 'passed', completed }],
        recentRecipients: new Map([['cycle-1:quiz_reminder', ['s2']]])
    });
    const { classes: [{ cycles: [round] }] } = await service.getSummary({ req: request() });
    assert.deepEqual([round.closedReason, round.completed, round.quizRemindedStudentIds, round.remindedStudentIds], ['passed', completed, ['s2'], []]);
});

test('each standard says how old its newest result is and whether to assess the others first', async () => {
    const cell = (date) => ({ standardId: 'std-1', latest: date ? { date } : null });
    const { service } = setup({
        unitResults: () => ({
            ...unitResults([standardSummary({ assessOthersFirst: { assessed: 1, total: 2 } })]),
            cells: [cell('2026-11-14T08:00:00Z'), cell('2026-10-01T08:00:00Z'), cell(null)]
        })
    });
    const { classes: [entry] } = await service.getSummary({ req: request() });
    assert.deepEqual(entry.standardSummaries[0].assessOthersFirst, { assessed: 1, total: 2 });
    assert.equal(entry.standardSummaries[0].lastResultAt.toISOString(), '2026-11-14T08:00:00.000Z');
});

test('without the new scoring the missed question describes the class and skips flagged ones', async () => {
    const item = (questionKey, extra) => ({
        questionKey, sourceId: 'quiz-1', questionText: questionKey, answers: 9, incorrect: 5, options: [], ...extra
    });
    const itemAnalysis = [item('flagged', { flagged: true }), item('kept')];
    const { service } = setup({ unitResults: () => unitResults([standardSummary({ itemAnalysis })]) });
    const { classes: [entry] } = await service.getSummary({ req: request() });
    assert.equal(entry.standardSummaries[0].missedQuestion.text, 'kept');
    assert.equal(entry.standardSummaries[0].missedQuestion.group, 'class');
});

test('cached entries expire and the oldest is dropped when the cache is full', () => {
    let time = 0;
    const cache = createTtlCache({ ttlMs: 10, maxEntries: 2, now: () => time });
    cache.set('a', 1);
    cache.set('b', 2);
    cache.set('c', 3);
    assert.equal(cache.get('a'), null);
    assert.equal(cache.get('c'), 3);
    time = 10;
    assert.equal(cache.get('c'), null);
});

const quizSource = (overrides = {}) => ({
    sourceType: 'in_app_quiz', sourceId: 'quiz-a', title: 'Verb check', date: '2026-11-20', countsForReport: true, ...overrides
});

const reportResults = (sources) => ({
    ...unitResults([standardSummary()]),
    cells: [{ studentId: 's1', standardId: 'std-1', reported: { level: 3 } }],
    policy: { levelCount: 4 },
    sources
});

const mark = (overrides = {}) => ({
    class: 'class-1', subject: 'english', student: 's1', standardAssignment: 'quiz-a', marks: 15, maxMarks: 20, ...overrides
});

test('quiz marks for every class come from one query inside the school and year', async () => {
    const { service, calls } = setup({
        assignments: [{ classId: 'class-1', subjectId: 'english' }, { classId: 'class-2', subjectId: 'english' }],
        classes: [{ _id: 'class-1', name: 'A' }, { _id: 'class-2', name: 'B' }],
        maps: ['class-1', 'class-2'].map((classId) => ({ classId, subject: 'english', sections: [{ unitKey: 'u', title: 'U' }] })),
        unitResults: ({ classId }) => reportResults(classId === 'class-1'
            ? [quizSource(), quizSource({ sourceType: 'google_form', sourceId: 'form-a', date: '2026-11-01' })]
            : [quizSource({ sourceType: 'gradebook_assessment', sourceId: 'group-a' })]),
        grades: [
            mark(), mark({ student: 's2', marks: 14 }), mark({ student: 's3', maxMarks: 0 }),
            // The same quiz in another subject belongs to somebody else's row.
            mark({ subject: 'math', marks: 1 }),
            { class: 'class-2', subject: 'english', student: 's9', assessmentGroupId: 'group-a', marks: 5, maxMarks: 10 }
        ]
    });
    const { classes: [first, second] } = await service.getSummary({ req: request() });

    assert.equal(calls.grades.length, 1);
    assert.equal(calls.grades[0].school, 'school-1');
    assert.equal(calls.grades[0].academicYear, YEAR);
    assert.deepEqual(calls.grades[0].class, { $in: ['class-1', 'class-2'] });
    assert.deepEqual(calls.grades[0].$or, [
        { standardAssignment: { $in: ['quiz-a'] } },
        { assignment: { $in: ['form-a'] } },
        { assessmentGroupId: { $in: ['group-a'] } }
    ]);
    assert.deepEqual(first.report.quizzes[0], {
        key: 'quiz-1', sourceType: 'in_app_quiz', title: 'Verb check', date: '2026-11-20',
        studentCount: 2, averagePercent: 72.5, averageMarks: 14.5, maxMarks: 20
    });
    // No gradebook row yet: the quiz stays, without an invented mark.
    assert.equal(first.report.quizzes[1].averagePercent, null);
    assert.equal(first.report.quizzes[1].studentCount, 0);
    assert.equal(second.report.quizzes[0].averagePercent, 50);
    assert.equal(JSON.stringify(first.report).includes('quiz-a'), false);
});

test('quizzes marked out of different totals send a percent only', async () => {
    const { service } = setup({
        unitResults: () => reportResults([quizSource()]),
        grades: [mark({ marks: 10, maxMarks: 20 }), mark({ student: 's2', marks: 10, maxMarks: 10 })]
    });
    const { classes: [entry] } = await service.getSummary({ req: request() });
    const [{ averagePercent, averageMarks, maxMarks }] = entry.report.quizzes;
    assert.deepEqual([averagePercent, averageMarks, maxMarks], [75, null, null]);
});

test('no quiz means no marks query', async () => {
    const { service, calls } = setup({
        unitResults: () => reportResults([quizSource({ sourceType: 'teacher_check' }), quizSource({ countsForReport: false })])
    });
    const { classes: [entry] } = await service.getSummary({ req: request() });
    assert.equal(calls.grades.length, 0);
    assert.equal(entry.report.scored, 1);
    assert.equal(entry.report.teacherCheckCount, 1);
});

test('a failed marks query still returns the summary, and is not cached', async () => {
    const { service, calls } = setup({
        unitResults: () => reportResults([quizSource()]), gradesError: new Error('slow database')
    });
    const { classes: [entry] } = await service.getSummary({ req: request() });
    assert.equal(entry.status, 'ready');
    assert.equal(entry.report.quizzes[0].averagePercent, null);
    await service.getSummary({ req: request() });
    assert.equal(calls.teacher, 2);
});

const twoClasses = {
    assignments: [
        { classId: 'class-1', subjectId: 'english' },
        { classId: 'class-1', subjectId: 'homeroom' },
        { classId: 'class-2', subjectId: 'english' }
    ],
    classes: [{ _id: 'class-1', name: 'A' }, { _id: 'class-2', name: 'B' }],
    subjects: [{ _id: 'english', name: 'English' }, { _id: 'homeroom', name: 'Homeroom' }],
    maps: []
};

test('asked for one class, reads only that one and still names them all', async () => {
    const { service, calls } = setup(twoClasses);
    const summary = await service.getSummary({ req: request(), classId: 'class-2' });
    assert.deepEqual(summary.classOptions, [{ id: 'class-1', name: 'A' }, { id: 'class-2', name: 'B' }]);
    assert.equal(summary.classId, 'class-2');
    assert.deepEqual(summary.classes.map((entry) => entry.classId), ['class-2']);
    assert.equal(calls.class.length, 1);

    const first = await service.getSummary({ req: request(), classId: 'default' });
    assert.equal(first.classId, 'class-1');
    await service.getSummary({ req: request(), classId: 'class-2' });
    assert.equal(calls.teacher, 2);
});

test('a subject with no standards and no map is not read', async () => {
    const { service } = setup(twoClasses);
    const { classes } = await service.getSummary({ req: request() });
    assert.deepEqual(classes.map((entry) => entry.subjectId), ['english', 'english']);
});
