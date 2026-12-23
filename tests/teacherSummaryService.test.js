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
    const calls = { unit: [], class: [], cycles: [], teacher: 0 };
    const track = (name, value) => ({ find: (query) => { queries[name] = query; return chain(value); } });
    const service = createTeacherSummaryService({
        models: {
            Class: track('class', options.classes || [{ _id: 'class-1', name: 'Grade 5-R' }]),
            Subject: track('subject', [{ _id: 'english', name: 'English' }]),
            StandardAssignment: track('practice', options.practice || []),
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
