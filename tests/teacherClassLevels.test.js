import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';

import { classSummary } from '../client/src/pages/teacher/academicExcellence/TeacherAcademicExcellencePage/utils/classSummary.js';
import { classLevels } from '../client/src/pages/teacher/dashboard/TeacherDashboardPage/utils/improvementModel.js';
import { createCurriculumLoopController } from '../controllers/curriculumLoopController.js';
import {
    classLevelsCache, clearTeacherSummaryAfterWrite, createClassLevelsCache
} from '../services/curriculumLoop/teacherSummaryCache.js';
import { createTeacherSummaryService } from '../services/curriculumLoop/teacherSummaryService.js';
import { createTtlCache } from '../utils/ttlCache.js';
import { teacherClassLevelsQuerySchema } from '../validators/curriculumLoopValidators.js';

const YEAR = '2026-2027';

const request = (overrides = {}) => ({
    schoolId: 'school-a', school: {}, user: { _id: 'user-1', role: 'teacher' }, query: {}, ...overrides
});

// Two schools and two teachers, so every filter has something to leave out.
const CLASSES = [
    { _id: 'class-1', name: 'Grade 5-Z', school: 'school-a', academicYear: YEAR, isActive: true },
    { _id: 'class-2', name: 'Grade 6-Z', school: 'school-a', academicYear: YEAR, isActive: true },
    { _id: 'class-b', name: 'Other school', school: 'school-b', academicYear: YEAR, isActive: true }
];
const SUBJECTS = [{ _id: 'english', name: 'English', school: 'school-a' }, { _id: 'english-b', name: 'English', school: 'school-b' }];
const ASSIGNMENTS = {
    'teacher-1': [{ classId: 'class-1', subjectId: 'english' }, { classId: 'class-b', subjectId: 'english-b' }],
    'teacher-2': [{ classId: 'class-2', subjectId: 'english' }]
};

const cell = (studentId, standardId, level) => ({ studentId, standardId, level: 'not_yet', reported: { level } });
const PERIOD_CELLS = {
    full_year: [
        cell('s1', 'a', 4), cell('s2', 'a', 3), cell('s3', 'a', 2), cell('s4', 'a', 1),
        cell('s1', 'b', 3), cell('s2', 'b', 2), cell('s3', 'b', null), cell('s1', 'practice', null)
    ],
    semester_1: [cell('s1', 'a', 1)],
    semester_2: []
};

const matches = (row, query) => Object.entries(query).every(([key, value]) => (
    value?.$in ? value.$in.includes(row[key]) : row[key] === value
));
const finder = (rows, queries) => ({
    find: (query) => {
        queries.push(query);
        const chain = { select: () => chain, lean: async () => rows.filter((row) => matches(row, query)) };
        return chain;
    }
});

const setup = ({ levelCount = 4, fails = () => false, schoolDefault = 'full_year', teacherOf } = {}) => {
    const calls = [];
    const queries = [];
    const results = {
        getUnitResults: async () => assert.fail('the card never reads one unit'),
        getClassResults: async (scope) => {
            calls.push(scope);
            if (fails(scope)) throw new Error('down');
            const period = scope.viewPeriod || schoolDefault;
            return {
                standards: [
                    { id: 'a', code: 'RL.5.1', name: 'First' }, { id: 'b', code: 'RL.5.2', name: 'Second' },
                    { id: 'practice', code: 'RL.5.3', name: 'Practice only' }
                ],
                cells: PERIOD_CELLS[period],
                sources: [{ sourceType: 'standards_test', sourceId: 'quiz-id', title: 'Quiz', date: '2026-12-01', countsForReport: true }],
                policy: { levelCount },
                period,
                students: [{ id: 's1', name: 'Sample Student' }],
                standardSummaries: []
            };
        }
    };
    const service = createTeacherSummaryService({
        models: {
            Class: finder(CLASSES, queries), Subject: finder(SUBJECTS, queries), CurriculumMap: finder([], queries),
            Standard: { distinct: async (field, query) => query.subject.$in },
            StandardAssignment: finder([], queries), Grade: finder([], queries)
        },
        results,
        cycles: { listCycles: async () => assert.fail('the card reads no support rounds') },
        levelsCache: createClassLevelsCache({ store: createTtlCache({ ttlMs: 1000, maxEntries: 9 }) }),
        resolveTeacher: teacherOf || (async (req) => ({ _id: req.user._id === 'user-1' ? 'teacher-1' : 'teacher-2' })),
        loadAssignments: async (teacherId) => ASSIGNMENTS[teacherId] || [],
        resolveYear: (requested) => requested || YEAR,
        log: { warn: () => {} }
    });
    return { service, results, calls, queries };
};

test('report levels cover all standards, with a count for each quizzed one', async () => {
    const { service } = setup();
    const { period, classes: [entry] } = await service.getClassLevels({ req: request() });
    assert.equal(period, 'full_year');
    assert.deepEqual(entry.report.levels, { beginning: 1, developing: 2, meets: 2, exceeds: 1 });
    assert.deepEqual(entry.standards.map(({ code, levels, scored }) => [code, levels.meets + levels.exceeds, scored]), [
        ['RL.5.1', 2, 4], ['RL.5.2', 1, 2]
    ]);
    assert.equal(JSON.stringify(entry).includes('quiz-id'), false, 'source ids stay on the server');
    assert.equal(JSON.stringify(entry).includes('Sample Student'), false, 'no student is named');
});

test('the card and Academic Excellence show the same numbers for the same class, subject and period', async () => {
    for (const levelCount of [3, 4, 5]) {
        const { service, results, calls } = setup({ levelCount });
        const controller = createCurriculumLoopController({ resultsService: results, teacherSummary: service });
        const get = (handler, query) => new Promise((resolve, reject) => {
            const res = { status: () => res, json: (body) => resolve(body.data) };
            handler(request({ query }), res, reject);
        });
        for (const period of ['full_year', 'semester_1', 'semester_2', undefined]) {
            const page = await get(controller.getClassResultsController, { classId: 'class-1', subjectId: 'english', academicYear: YEAR, period });
            const { classes: [entry] } = await get(controller.getTeacherClassLevelsController, { period });
            const onPage = classSummary({ cells: page.cells, mode: 'reported', levelCount });
            const onCard = classLevels(entry);
            assert.deepEqual([onCard.levels.meets + onCard.levels.exceeds, onCard.scored, onCard.therePercent, entry.report.standardCount],
                [onPage.there, onPage.total, onPage.percent, onPage.standardCount]);
            for (const { tone, count } of onPage.parts) assert.equal(onCard.levels[tone], count, tone);

            const [asked, answered] = calls.slice(-2).map(({ classId, subjectId, academicYear, viewPeriod }) => (
                { classId, subjectId, academicYear, viewPeriod: viewPeriod || null }
            ));
            assert.deepEqual(answered, asked, 'both ask the same question');
        }
    }
});

test('a teacher sees only their own classes, and only inside their school', async () => {
    const { service, calls, queries } = setup();
    const own = await service.getClassLevels({ req: request() });
    assert.deepEqual(own.classes.map((entry) => entry.classId), ['class-1'], 'a class of another school is left out');
    const other = await service.getClassLevels({ req: request({ user: { _id: 'user-2', role: 'teacher' } }) });
    assert.deepEqual(other.classes.map((entry) => entry.classId), ['class-2'], 'and nobody gets another teacher\'s cached answer');

    const elsewhere = await service.getClassLevels({ req: request({ schoolId: 'school-b' }) });
    assert.deepEqual(elsewhere.classes.map((entry) => entry.classId), ['class-b']);
    assert.ok(queries.every((query) => ['school-a', 'school-b'].includes(query.school)), 'every read names the school');
    assert.ok(calls.every((scope) => scope.req.schoolId), 'the results engine gets the same request');
});

test('an account without a teacher profile gets a clear 404', async () => {
    const { service } = setup({ teacherOf: async () => null });
    await assert.rejects(service.getClassLevels({ req: request() }), (error) => error.statusCode === 404 || error.status === 404);
});

test('each period is cached on its own, and a refresh reads again', async () => {
    const { service, calls } = setup();
    const load = (options) => service.getClassLevels({ req: request(), ...options });
    await load();
    await load();
    assert.equal(calls.length, 1);
    assert.equal((await load({ viewPeriod: 'semester_1' })).classes[0].report.scored, 1);
    assert.equal(calls.length, 2);
    await load({ refresh: true });
    assert.equal(calls.length, 3);
    await load({ academicYear: '2025-2026' });
    assert.equal((await load()).academicYear, YEAR);
});

test('a class that fails is marked, and the answer is not kept', async () => {
    let down = true;
    const { service } = setup({ fails: () => down });
    assert.equal((await service.getClassLevels({ req: request() })).classes[0].status, 'failed');
    down = false;
    assert.equal((await service.getClassLevels({ req: request() })).classes[0].status, 'ready');
});

test('a write in Academic Excellence clears every period of that teacher', () => {
    const owner = request();
    const other = request({ user: { _id: 'user-2' } });
    const summary = { academicYear: YEAR, classes: [] };
    for (const period of ['', 'full_year', 'semester_1', 'semester_2']) classLevelsCache.write(owner, summary, period);
    classLevelsCache.write(other, summary, '');
    const res = Object.assign(new EventEmitter(), { statusCode: 200 });
    clearTeacherSummaryAfterWrite({ ...owner, method: 'POST' }, res, () => {});
    res.emit('finish');
    for (const period of ['', 'full_year', 'semester_1', 'semester_2']) assert.equal(classLevelsCache.read(owner, YEAR, period), null);
    assert.equal(classLevelsCache.read(other, YEAR, ''), summary);
    classLevelsCache.clear(other);
});

test('only a known period is accepted', () => {
    assert.equal(teacherClassLevelsQuerySchema.safeParse({}).success, true);
    assert.equal(teacherClassLevelsQuerySchema.safeParse({ period: 'semester_2' }).success, true);
    assert.equal(teacherClassLevelsQuerySchema.safeParse({ period: 'quarter_9' }).success, false);
});
