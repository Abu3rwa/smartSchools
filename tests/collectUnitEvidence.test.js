import assert from 'node:assert/strict';
import test from 'node:test';

import { createCollectUnitEvidence } from '../services/curriculumLoop/evidence/collectUnitEvidence.js';

const chain = (value) => {
    const wrapper = {
        select: () => wrapper,
        sort: () => wrapper,
        lean: async () => value
    };
    return wrapper;
};

const unit = {
    unitKey: 'u1',
    title: 'Fractions',
    items: [{ standards: [{ standardId: 'std-1', code: '5.NF.1', title: 'Fractions', isPriority: true }] }]
};

const roster = [
    { _id: 'stu-1', firstName: 'Amy', lastName: 'Zed' },
    { _id: 'stu-2', firstName: 'Bilal' }
];

const testRow = {
    studentId: 'stu-1',
    standardId: 'std-1',
    sourceType: 'standards_test',
    sourceId: 'sa-1',
    sourceTitle: 'Fractions test',
    date: new Date('2026-11-06T00:00:00.000Z'),
    percent: 80,
    role: null
};

const quizRow = {
    studentId: 'stu-1',
    standardId: 'std-1',
    sourceType: 'gradebook_assessment',
    sourceId: 'g-1',
    sourceTitle: 'Fractions quiz',
    date: new Date('2026-11-10T00:00:00.000Z'),
    percent: 60,
    role: null
};

const build = ({
    testResult = { rows: [], sources: [] },
    quizResult = { rows: [], sources: [] },
    formResult = { rows: [], sources: [] },
    links = []
} = {}) => {
    const calls = {};

    return {
        calls,
        testSource: {
            collect: async (scope) => {
                calls.testScope = scope;
                return testResult;
            }
        },
        quizSource: {
            collect: async (scope) => {
                calls.quizScope = scope;
                return quizResult;
            }
        },
        formSource: {
            collect: async (scope) => {
                calls.formScope = scope;
                return formResult;
            }
        },
        loadRoster: async (args) => {
            calls.rosterArgs = args;
            return roster;
        },
        models: {
            CurriculumUnitAssessment: {
                find: (query) => {
                    calls.linksQuery = query;
                    return chain(links);
                }
            }
        }
    };
};

const scope = {
    schoolId: 'school-1',
    classId: 'class-1',
    subjectId: 'subject-1',
    academicYear: '2026-2027',
    unit
};

test('merges both sources, attaches roles and link state, and sorts by date', async () => {
    const { calls, testSource, quizSource, formSource, loadRoster, models } = build({
        testResult: {
            rows: [testRow],
            sources: [{ sourceType: 'standards_test', sourceId: 'sa-1', title: 'Fractions test', date: '2026-11-05T00:00:00.000Z' }]
        },
        quizResult: {
            rows: [quizRow],
            sources: [{ sourceType: 'gradebook_assessment', sourceId: 'g-1', title: 'Fractions quiz', date: '2026-11-09T00:00:00.000Z' }]
        },
        links: [{ role: 'unit_test', sourceType: 'standard_assignment', standardAssignment: 'sa-1', assessmentGroupId: null }]
    });
    const service = createCollectUnitEvidence({ testSource, quizSource, formSource, loadRoster, models });

    const result = await service.collectUnitEvidence(scope);

    assert.equal(result.standards.length, 1);
    assert.equal(result.standards[0].id, 'std-1');
    assert.equal(result.standards[0].isPriority, true);

    assert.deepEqual(result.students, [
        { id: 'stu-1', name: 'Amy Zed' },
        { id: 'stu-2', name: 'Bilal' }
    ]);

    assert.deepEqual(calls.testScope.standardIds, ['std-1']);
    assert.deepEqual(calls.testScope.studentIds, ['stu-1', 'stu-2']);
    assert.deepEqual(calls.rosterArgs, { schoolId: 'school-1', classId: 'class-1' });
    assert.equal(calls.linksQuery.unitKey, 'u1');

    assert.equal(result.rows.length, 2);
    assert.equal(result.rows[0].sourceId, 'g-1');
    assert.equal(result.rows[0].role, null);
    assert.equal(result.rows[0].purpose, 'unclassified');
    assert.equal(result.rows[1].sourceId, 'sa-1');
    assert.equal(result.rows[1].role, 'unit_test');
    assert.equal(result.rows[1].purpose, 'summative');

    assert.equal(result.sources.length, 2);
    const linked = result.sources.find((source) => source.sourceId === 'sa-1');
    assert.equal(linked.linked, true);
    assert.equal(linked.role, 'unit_test');
    const unlinked = result.sources.find((source) => source.sourceId === 'g-1');
    assert.equal(unlinked.linked, false);
    assert.equal(unlinked.role, null);
    assert.equal(result.sources[0].sourceId, 'g-1');
});

test('a google form row picks up its link role and source state', async () => {
    const formRow = {
        studentId: 'stu-1',
        standardId: 'std-1',
        sourceType: 'google_form',
        sourceId: 'form-1',
        sourceTitle: 'Fractions form',
        date: new Date('2026-11-12T00:00:00.000Z'),
        percent: 75,
        role: null
    };
    const { formSource, loadRoster, models } = build({
        formResult: {
            rows: [formRow],
            sources: [{ sourceType: 'google_form', sourceId: 'form-1', title: 'Fractions form', date: '2026-11-12T00:00:00.000Z' }]
        },
        links: [{ role: 'quick_check', sourceType: 'google_form', googleFormAssignment: 'form-1' }]
    });
    const service = createCollectUnitEvidence({
        testSource: { collect: async () => ({ rows: [], sources: [] }) },
        quizSource: { collect: async () => ({ rows: [], sources: [] }) },
        formSource,
        loadRoster,
        models
    });

    const result = await service.collectUnitEvidence(scope);

    assert.equal(result.rows.length, 1);
    assert.equal(result.rows[0].role, 'quick_check');
    assert.equal(result.rows[0].purpose, 'formative');
    assert.equal(result.sources.length, 1);
    assert.equal(result.sources[0].sourceType, 'google_form');
    assert.equal(result.sources[0].linked, true);
    assert.equal(result.sources[0].role, 'quick_check');
});

test('a unit without standards returns the roster but collects nothing', async () => {
    const { calls, testSource, quizSource, formSource, loadRoster, models } = build();
    const service = createCollectUnitEvidence({ testSource, quizSource, formSource, loadRoster, models });

    const result = await service.collectUnitEvidence({ ...scope, unit: { unitKey: 'u2', items: [] } });

    assert.deepEqual(result.standards, []);
    assert.equal(result.students.length, 2);
    assert.deepEqual(result.rows, []);
    assert.deepEqual(result.sources, []);
    assert.equal(calls.testScope, undefined);
});

test('an empty roster skips both sources', async () => {
    const { calls, testSource, quizSource, formSource, models } = build();
    const service = createCollectUnitEvidence({
        testSource,
        quizSource,
        formSource,
        loadRoster: async () => [],
        models
    });

    const result = await service.collectUnitEvidence(scope);

    assert.deepEqual(result.students, []);
    assert.deepEqual(result.rows, []);
    assert.equal(calls.testScope, undefined);
});
