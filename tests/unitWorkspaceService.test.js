import assert from 'node:assert/strict';
import test from 'node:test';

import { createUnitWorkspaceService, packCells } from '../services/curriculumLoop/unitWorkspaceService.js';

const cell = (studentId, standardId, overrides = {}) => ({
    studentId, standardId, level: 'no_evidence', latest: null, evidenceCount: 0, reported: { level: null, overridden: false }, ...overrides
});
const worked = cell('s1', 'd1', { level: 'met', evidenceCount: 2 });
const levelSetByTeacher = cell('s2', 'd1', { reported: { level: 3, overridden: true } });
const cells = [worked, cell('s1', 'd2'), levelSetByTeacher, cell('s2', 'd2')];

const map = {
    _id: 'map1',
    academicYear: '2026-2027',
    currentUnitKey: 'u2',
    sections: [{ unitKey: 'u1', title: 'One', items: [] }, { unitKey: 'u2', title: 'Two', items: [] }]
};

const setup = ({ loadMap = async () => map, listCycles = async () => ({ cycles: [{ id: 'c1' }] }), getUnitResults } = {}) => {
    const calls = [];
    const service = createUnitWorkspaceService({
        loadMap: async (options) => {
            calls.push('map');
            return loadMap(options);
        },
        cycles: { listCycles },
        results: {
            getUnitResults: getUnitResults || (async (options) => {
                calls.push(options);
                return { cells, evidence: { rows: ['private'] } };
            }),
            getClassResults: async (options) => {
                calls.push({ ...options, all: true });
                return { cells, evidence: { rows: ['private'] } };
            }
        }
    });
    return { calls, service };
};
const scope = { req: { schoolId: 'school1' }, classId: 'k1', subjectId: 'sub1', academicYear: '2026-2027' };

test('units, results and rounds arrive together from one read of the map', async () => {
    const { calls, service } = setup();
    const answer = await service.open({ ...scope, unitKey: 'u1', viewPeriod: 'semester_1' });

    assert.equal(calls.filter((call) => call === 'map').length, 1);
    assert.deepEqual(calls[1].loadedUnit, { map, unit: map.sections[0] });
    assert.equal(calls[1].viewPeriod, 'semester_1');
    assert.equal(answer.unitKey, 'u1');
    assert.equal(answer.mapId, 'map1');
    assert.deepEqual(answer.units.map((unit) => unit.key), ['u1', 'u2']);
    assert.deepEqual(answer.results.cycles, [{ id: 'c1' }]);
    assert.equal('evidence' in answer.results, false, 'answers stay on the server');
});

test('without a known unit the current one opens, then the first', async () => {
    const { service } = setup();
    assert.equal((await service.open(scope)).unitKey, 'u2');
    assert.equal((await service.open({ ...scope, unitKey: 'removed' })).unitKey, 'u2');

    const noCurrent = setup({ loadMap: async () => ({ ...map, currentUnitKey: '' }) });
    assert.equal((await noCurrent.service.open(scope)).unitKey, 'u1');
});

test('all standards open when asked for, or when the class has no units', async () => {
    const asked = setup();
    const all = await asked.service.open({ ...scope, allStandards: true });
    assert.equal(asked.calls[1].all, true);
    assert.equal(all.unitKey, '');
    assert.equal(all.units.length, 2);

    const none = setup({ loadMap: async () => null });
    const answer = await none.service.open(scope);
    assert.deepEqual(answer.units, []);
    assert.equal(none.calls[1].all, true);
});

test('all standards come with the support rounds of every unit', async () => {
    const asked = [];
    const { calls, service } = setup({
        listCycles: async (options) => {
            asked.push(options);
            return { cycles: [{ id: 'c1', unitKey: 'u1' }, { id: 'c2', unitKey: 'u2' }] };
        }
    });
    const answer = await service.open({ ...scope, unitKey: 'u1', allStandards: true });

    assert.equal(asked[0].unitKey, undefined);
    assert.deepEqual(answer.results.cycles.map((cycle) => cycle.unitKey), ['u1', 'u2']);
    assert.equal(calls[1].evidenceRowsIfFullYear, true, 'rounds reuse this calculation');
    assert.equal('evidence' in answer.results, false);

    const failed = setup({ listCycles: async () => { throw new Error('timeout'); } });
    assert.equal((await failed.service.open({ ...scope, allStandards: true })).results.cycles, null);
});

test('a refused or failed read is an error, and only failed rounds are left for the page to ask for', async () => {
    const refused = Object.assign(new Error('You are not assigned to this class and subject'), { statusCode: 403 });
    await assert.rejects(setup({ loadMap: async () => { throw refused; } }).service.open(scope), refused);
    await assert.rejects(setup({ getUnitResults: async () => { throw refused; }, listCycles: async () => ({ cycles: [] }) }).service.open(scope), refused);

    const { service } = setup({ listCycles: async () => { throw new Error('timeout'); } });
    assert.equal((await service.open(scope)).results.cycles, null);
});

test('only cells without any work are packed away', () => {
    const packed = packCells({ cells });
    assert.deepEqual(packed.cells, [worked, levelSetByTeacher]);
    assert.equal('studentId' in packed.emptyCell, false);
    const practised = { ...cells.find((cell) => cell.evidenceCount === 0 && !cell.reported?.overridden), skillpath: { answered: 3, right: 2 } };
    assert.deepEqual(packCells({ cells: [...cells, practised] }).cells, [worked, levelSetByTeacher, practised], 'free practice is kept');
    const full = { cells: [worked] };
    assert.equal(packCells(full), full);
});
