import test from 'node:test';
import assert from 'node:assert/strict';

import { openResults, unpackCells } from './openResults.js';

const units = [{ key: 'u1' }, { key: 'u2' }];
const scope = { classId: 'c', subjectId: 's', academicYear: '2026-2027', unitKey: '', allStandards: false, sources: null, period: '' };
const failure = (message) => Object.assign(new Error(message), { response: { data: { message } } });
const fail = (message) => async () => { throw failure(message); };

test('cells without work are put back in grid order', () => {
  const worked = { studentId: 'b', standardId: '1', level: 'met' };
  const unpacked = unpackCells({
    students: [{ id: 'a' }, { id: 'b' }],
    standards: [{ id: '1' }, { id: '2' }],
    cells: [worked],
    emptyCell: { level: 'no_evidence' }
  });
  assert.deepEqual(unpacked.cells, [
    { studentId: 'a', standardId: '1', level: 'no_evidence' },
    { studentId: 'a', standardId: '2', level: 'no_evidence' },
    worked,
    { studentId: 'b', standardId: '2', level: 'no_evidence' }
  ]);
  assert.equal('emptyCell' in unpacked, false);

  const full = { students: [], standards: [], cells: [worked] };
  assert.equal(unpackCells(full), full);
});

test('the page opens with one request', async () => {
  const service = { openWorkspace: async () => ({ units, currentUnitKey: 'u2', mapId: 'm', unitKey: 'u2', results: { cells: [] } }) };
  const opened = await openResults({ service, ...scope });
  assert.equal(opened.unitKey, 'u2');
  assert.deepEqual(opened.results, { cells: [] });
  assert.equal(opened.resultsError, null);
});

test('when that fails the units still show, with the reason the results did not load', async () => {
  const asked = [];
  const service = {
    openWorkspace: fail('together'),
    listUnits: async () => ({ units, currentUnitKey: 'u2' }),
    getUnitResults: async (options) => { asked.push(options.unitKey); throw failure('results'); },
    getClassResults: fail('class')
  };
  const opened = await openResults({ service, ...scope });
  assert.deepEqual(asked, ['u2']);
  assert.deepEqual(opened.units, units);
  assert.equal(opened.results, null);
  assert.equal(opened.resultsError.message, 'results');

  const noUnits = await openResults({ service: { ...service, listUnits: async () => ({ units: [] }) }, ...scope });
  assert.equal(noUnits.resultsError.message, 'class');
});

test('a class that cannot be opened is an error, never an empty page', async () => {
  const service = { openWorkspace: fail('together'), listUnits: fail('not your class') };
  await assert.rejects(openResults({ service, ...scope }), /not your class/);
});
