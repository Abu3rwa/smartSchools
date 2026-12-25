import test from 'node:test';
import assert from 'node:assert/strict';

import { homeUnitOf, homeUnitsOf, withUnitStandards } from './homeUnit.js';

const unit = (key, startWeek, ids, extra = {}) => ({
  key, startWeek, endWeek: startWeek + 3, standards: ids.map((id) => ({ id, code: `RL.5.${id}`, name: `Skill ${id}` })), ...extra
});
const units = [unit('u1', 1, ['1', '2']), unit('u2', 5, ['1', '3']), unit('u3', 9, ['1', '4']), unit('u4', 20, ['1', '5'])];
const scope = { units, currentUnitKey: 'u1', currentWeek: 10, cycles: [] };

test('1. an open support round keeps its unit', () => {
  const cycles = [
    { standardId: '1', unitKey: 'u2', status: 'open', createdAt: '2026-10-01' },
    { standardId: '1', unitKey: 'u4', status: 'open', createdAt: '2026-11-01' },
    { standardId: '1', unitKey: 'u3', status: 'closed', createdAt: '2026-12-01' },
    { standardId: '2', unitKey: 'u1', status: 'open', createdAt: '2026-12-02' }
  ];
  assert.equal(homeUnitOf({ ...scope, standardId: '1', cycles }), 'u4', 'the newest open round of this standard');
});

test('a round in a unit that no longer has the standard cannot be its home', () => {
  const cycles = [{ standardId: '3', unitKey: 'removed', status: 'open' }, { standardId: '3', unitKey: 'u1', status: 'open' }];
  assert.equal(homeUnitOf({ ...scope, standardId: '3', cycles }), 'u2');
});

test('2. else the current unit, when it has the standard', () => {
  assert.equal(homeUnitOf({ ...scope, standardId: '1' }), 'u1');
});

test('3. else the unit that started last', () => {
  assert.equal(homeUnitOf({ ...scope, standardId: '1', currentUnitKey: '' }), 'u3');
  assert.equal(homeUnitOf({ ...scope, standardId: '1', currentUnitKey: 'u4', currentWeek: 6, units: units.slice(0, 3) }), 'u2');
});

test('4. else any unit that has it', () => {
  assert.equal(homeUnitOf({ ...scope, standardId: '5' }), 'u4', 'not started yet');
  assert.equal(homeUnitOf({ ...scope, standardId: '3', currentWeek: null }), 'u2', 'the week is not known');
});

test('5. else none', () => {
  assert.equal(homeUnitOf({ ...scope, standardId: '9' }), '');
  assert.equal(homeUnitOf({ ...scope, standardId: '1', units: [] }), '');
  const codeOnly = [{ key: 'u9', startWeek: 1, standards: [{ id: null, code: 'RL.5.9' }] }];
  assert.equal(homeUnitOf({ ...scope, standardId: '9', units: codeOnly }), '', 'the server matches by id, never by code');
});

test('every standard on the page has its own home unit', () => {
  const homes = homeUnitsOf({ ...scope, standards: [{ id: '2' }, { id: '3' }, { id: '9' }] });
  assert.deepEqual([...homes], [['2', 'u1'], ['3', 'u2'], ['9', '']]);
});

test('standards nobody has worked on come from the units, and results stay as they are', () => {
  const summary = { standardId: '3', met: 1, notYet: 1 };
  const results = { students: [{ id: 's1' }, { id: 's2' }], standards: [{ id: '3', code: 'RL.5.3', isPriority: false }], standardSummaries: [summary], cells: [] };
  const priority = [unit('u1', 1, ['10', '2']), { key: 'u2', standards: [{ id: '3', code: 'RL.5.3', isPriority: true }, { id: null, code: 'X' }] }];
  const merged = withUnitStandards(results, priority);
  assert.deepEqual(merged.standards.map((standard) => standard.id), ['2', '3', '10']);
  assert.equal(merged.standards[1].isPriority, true);
  assert.equal(merged.standardSummaries[0], summary);
  assert.deepEqual(merged.standardSummaries[1].noEvidenceStudentIds, ['s1', 's2']);
  assert.equal(withUnitStandards(null, priority), null);
});

test('standards with free practice only join the list, with their practice', () => {
  const practised = { studentId: 's1', standardId: '2', skillpath: { answered: 3, right: 1 } };
  const outside = { studentId: 's1', standardId: '7', skillpath: { answered: 5, right: 5 } };
  const results = {
    students: [{ id: 's1' }], standards: [], standardSummaries: [], cells: [],
    practiceOnly: { standards: [{ id: '2', code: 'RL.5.2' }, { id: '7', code: 'RL.5.7' }], cells: [practised, outside] }
  };
  const merged = withUnitStandards(results, [{ key: 'u1', standards: [{ id: '2', code: 'RL.5.2', isPriority: true }] }]);
  assert.deepEqual(merged.standards.map(({ id, isPriority = false }) => [id, isPriority]), [['2', true], ['7', false]]);
  assert.deepEqual(merged.cells, [practised, outside]);
  assert.deepEqual(merged.standardSummaries.map(({ notYet, noEvidence }) => [notYet, noEvidence]), [[0, 1], [0, 1]]);
});
