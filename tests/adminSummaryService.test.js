import assert from 'node:assert/strict';
import test from 'node:test';

import { createAdminSummaryService } from '../services/curriculumLoop/adminSummaryService.js';

const chain = (value) => {
    const wrapper = {
        select: () => wrapper,
        populate: () => wrapper,
        sort: () => wrapper,
        lean: async () => value
    };
    return wrapper;
};

const classDoc = (id, name, grade, section, subjects) => ({
    _id: id,
    name,
    grade,
    section,
    subjects: subjects.map((subjectId) => ({ subject: { _id: subjectId, name: `Subject ${subjectId}` } }))
});

const summariesFor = (counts) => counts.map((count, index) => ({
    standardId: `std-${index}`,
    met: count.met || 0,
    notYet: count.notYet || 0,
    insufficient: count.insufficient || 0
}));

const buildService = (options = {}) => {
    const queries = { class: null, map: null, cycle: null };
    const calls = [];
    const service = createAdminSummaryService({
        classModel: {
            find: (query) => {
                queries.class = query;
                return chain(options.classes || []);
            }
        },
        mapModel: {
            find: (query) => {
                queries.map = query;
                return chain(options.maps || []);
            }
        },
        cycleModel: {
            find: (query) => {
                queries.cycle = query;
                return chain(options.cycles || []);
            }
        },
        engine: {
            getClassResults: async (scope) => {
                calls.push(scope);
                const results = options.results || {};
                const found = results[`${scope.classId}:${scope.subjectId}`];
                if (found instanceof Error) throw found;
                return results[`${scope.classId}:${scope.subjectId}`] || { standardSummaries: [] };
            }
        },
        resolveYear: options.resolveYear || ((requested, school) => requested || school?.academicYear || '2026-2027'),
        concurrency: options.concurrency || 4
    });
    return { service, queries, calls };
};

const req = {
    schoolId: 'school-1',
    school: { academicYear: '2026-2027' },
    departmentId: null,
    user: { _id: 'admin-1', role: 'admin' }
};

test('summarizes met standards, current unit and open cycles per class + subject', async () => {
    const { service, queries, calls } = buildService({
        classes: [
            classDoc('class-1', 'Grade 5-A', 5, 'A', ['sub-1', 'sub-2']),
            classDoc('class-2', 'Grade 6-B', 6, 'B', ['sub-1'])
        ],
        results: {
            'class-1:sub-1': {
                standardSummaries: summariesFor([
                    { met: 4, notYet: 0 },
                    { met: 2, notYet: 3 },
                    { met: 0, notYet: 0, insufficient: 2 }
                ])
            },
            'class-1:sub-2': { standardSummaries: [] },
            'class-2:sub-1': { standardSummaries: summariesFor([{ met: 3, notYet: 0 }]) }
        },
        maps: [{
            classId: 'class-1',
            subject: 'sub-1',
            currentUnitKey: 'u2',
            sections: [
                { unitKey: 'u1', title: 'Fractions' },
                { unitKey: 'u2', title: 'Decimals' }
            ]
        }],
        cycles: [
            { class: 'class-1', subject: 'sub-1', decision: 'whole_class' },
            { class: 'class-1', subject: 'sub-1', decision: 'small_group' },
            { class: 'class-1', subject: 'sub-1', decision: 'move_on' }
        ]
    });

    const summary = await service.getSummary({ req, academicYear: '2026-2027' });

    assert.equal(summary.academicYear, '2026-2027');
    assert.equal(summary.classes.length, 2);
    assert.equal(calls.length, 3, 'one evidence pass per class + subject');

    const first = summary.classes[0];
    assert.equal(first.className, 'Grade 5-A');
    assert.equal(first.hasEvidence, true);
    assert.deepEqual(first.subjects.map((row) => row.subjectId), ['sub-1', 'sub-2']);

    const subOne = first.subjects[0];
    assert.equal(subOne.evidencedStandards, 3);
    assert.equal(subOne.metStandards, 1, 'only a standard with met and no not-yet counts as met');
    assert.equal(subOne.metPercent, 33);
    assert.equal(subOne.currentUnitKey, 'u2');
    assert.equal(subOne.currentUnitTitle, 'Decimals');
    assert.equal(subOne.openReteach, 1);
    assert.equal(subOne.openSupport, 1, 'move_on cycles are not an open support load');

    const subTwo = first.subjects[1];
    assert.equal(subTwo.hasEvidence, false);
    assert.equal(subTwo.metPercent, 0);
    assert.equal(subTwo.currentUnitTitle, '');

    const second = summary.classes[1];
    assert.equal(second.hasEvidence, true);
    assert.equal(second.subjects[0].metPercent, 100);

    assert.deepEqual(summary.totals, {
        classes: 2,
        classSubjects: 3,
        withEvidence: 2,
        withoutEvidence: 1,
        classesWithoutEvidence: 0
    });

    assert.equal(queries.class.school, 'school-1');
    assert.equal(queries.class.academicYear, '2026-2027');
    assert.equal(queries.map.academicYear, '2026-2027');
    assert.equal(queries.cycle.status, 'open');
    assert.deepEqual(queries.cycle['actions.0'], { $exists: true }, 'a plan with nothing sent is not an open round');
});

test('a class with no subject rows is listed and counted as no evidence', async () => {
    const { service } = buildService({
        classes: [classDoc('class-1', 'Grade 5-A', 5, 'A', [])],
        cycles: []
    });

    const summary = await service.getSummary({ req });

    assert.equal(summary.classes.length, 1);
    assert.deepEqual(summary.classes[0].subjects, []);
    assert.equal(summary.classes[0].hasEvidence, false);
    assert.equal(summary.totals.classesWithoutEvidence, 1);
});

test('a department-scoped principal only reads classes and maps in the department', async () => {
    const { service, queries } = buildService({
        classes: [classDoc('class-1', 'Grade 5-A', 5, 'A', ['sub-1'])],
        results: { 'class-1:sub-1': { standardSummaries: [] } },
        maps: [],
        cycles: []
    });

    await service.getSummary({
        req: { ...req, departmentId: 'dept-1', user: { role: 'department_principal' } }
    });

    assert.equal(queries.class.department, 'dept-1');
    assert.equal(queries.map.department, 'dept-1');
    assert.deepEqual(queries.cycle.class.$in, ['class-1']);
});

test('the requested academic year wins over the school default and is reused in every query', async () => {
    const { service, queries } = buildService({
        classes: [classDoc('class-1', 'Grade 5-A', 5, 'A', ['sub-1'])],
        results: { 'class-1:sub-1': { standardSummaries: summariesFor([{ met: 1, notYet: 0 }]) } }
    });

    const summary = await service.getSummary({ req, academicYear: '2025-2026' });

    assert.equal(summary.academicYear, '2025-2026');
    assert.equal(queries.class.academicYear, '2025-2026');
    assert.equal(queries.map.academicYear, '2025-2026');
    assert.equal(queries.cycle.academicYear, '2025-2026');
});

test('duplicate subject entries on a class are collapsed to one row', async () => {
    const { service, calls } = buildService({
        classes: [{
            _id: 'class-1',
            name: 'Grade 5-A',
            grade: 5,
            section: 'A',
            subjects: [
                { subject: { _id: 'sub-1', name: 'English' } },
                { subject: { _id: 'sub-1', name: 'English' } }
            ]
        }],
        results: { 'class-1:sub-1': { standardSummaries: [] } }
    });

    const summary = await service.getSummary({ req });

    assert.equal(calls.length, 1);
    assert.equal(summary.classes[0].subjects.length, 1);
});

test('a pair that fails is marked and one that is not allowed is left out; the rest still load', async () => {
    const denied = Object.assign(new Error('You are not assigned to this class and subject'), { statusCode: 403 });
    const options = {
        classes: [classDoc('c1', 'Grade 5-Z', 5, 'Z', ['ela', 'math', 'art']), classDoc('c2', 'Grade 5-R', 5, 'R', ['math'])],
        results: {
            'c1:ela': { standardSummaries: summariesFor([{ met: 1 }]), period: { id: 'full_year' } },
            'c1:math': new Error('database timeout'),
            'c1:art': denied,
            'c2:math': denied
        }
    };
    const summary = await buildService(options).service.getSummary({ req });

    assert.deepEqual(summary.classes.map((row) => row.className), ['Grade 5-Z']);
    assert.deepEqual(summary.classes[0].subjects.map((row) => [row.subjectId, row.unavailable === true]), [['ela', false], ['math', true]]);
    assert.equal(summary.totals.withoutEvidence, 0);
    assert.deepEqual(summary.period, { id: 'full_year' });
    await assert.rejects(buildService({
        ...options, classes: [classDoc('c1', 'Grade 5-Z', 5, 'Z', ['math'])]
    }).service.getSummary({ req }), /database timeout/);
});
