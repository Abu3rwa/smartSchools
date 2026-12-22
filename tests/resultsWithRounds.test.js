import test from 'node:test';
import assert from 'node:assert/strict';

import { createReteachCycleService } from '../services/curriculumLoop/reteachCycleService.js';
import { loadResultsWithRounds } from '../services/curriculumLoop/resultsWithRounds.js';

const openCycle = {
    _id: 'c1', class: 'k1', subject: 'sub1', academicYear: '2026-2027', unitKey: 'u1', standard: 'std1',
    status: 'open', students: ['s1'], actions: [], createdAt: new Date('2026-12-01'), baseline: {}
};
const chain = (value) => {
    const query = Object.fromEntries(['sort', 'limit', 'select', 'lean'].map((name) => [name, () => query]));
    query.then = (resolve, reject) => Promise.resolve(value).then(resolve, reject);
    return query;
};
const RESULTS = { students: [{ id: 's1', name: 'One' }], cells: [], standards: [], standardSummaries: [] };

const setup = (unitResults) => {
    const calculations = [];
    const cycles = createReteachCycleService({
        models: {
            ReteachCycle: { find: () => chain([openCycle]) },
            PracticeSession: { find: () => chain([]) },
            StandardsGradebookEntry: { find: () => chain([]) }
        },
        assertAccess: async () => {},
        outcomeResultsLoader: async () => {
            calculations.push('rounds');
            return { ...RESULTS, evidence: { rows: [] } };
        }
    });
    const results = {
        getUnitResults: async (options) => {
            calculations.push(options);
            return unitResults;
        }
    };
    return { calculations, cycles, results };
};
const scope = { req: { schoolId: 'school1' }, classId: 'k1', subjectId: 'sub1', academicYear: '2026-2027', unitKey: 'u1' };

test('the rounds reuse the results that were just calculated', async () => {
    const { calculations, cycles, results } = setup({ ...RESULTS, evidence: { rows: [] } });
    const answer = await loadResultsWithRounds({ results, cycles, scope });
    assert.equal(calculations.length, 1);
    assert.equal(calculations[0].evidenceRowsIfFullYear, true);
    assert.equal('evidence' in answer.unitResults, false, 'answers stay on the server');
    assert.ok(answer.cycles[0].outcomes);
});

test('results for one semester are not used for rounds, which need the full year', async () => {
    const { calculations, cycles, results } = setup(RESULTS);
    const answer = await loadResultsWithRounds({ results, cycles, scope });
    assert.deepEqual(calculations.slice(1), ['rounds']);
    assert.ok(answer.cycles[0].outcomes);
});
