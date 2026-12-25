import test from 'node:test';
import assert from 'node:assert/strict';

import { homeUnitOf } from './homeUnit.js';
import { recordResponse } from './recordResponse.js';

const units = [
  { key: 'u1', startWeek: 1, standards: [{ id: 'a' }] },
  { key: 'u2', startWeek: 5, standards: [{ id: 'b' }] }
];
const setup = () => {
  const sent = [];
  return {
    sent,
    service: {
      createReteachCycle: async (request) => { sent.push(request); return { id: 'new', status: 'open' }; },
      updateReteachCycle: async (request) => { sent.push(request); return { decisionNote: request.note }; }
    }
  };
};
const base = { classId: 'k', subjectId: 's', academicYear: '2026-2027', cycles: [] };
const homeOf = (standardId, cycles = []) => homeUnitOf({ standardId, units, currentUnitKey: 'u1', currentWeek: 6, cycles });

test('a response from the all-standards page is sent with the home unit of its standard', async () => {
  const { sent, service } = setup();
  for (const id of ['a', 'b']) {
    await recordResponse({ ...base, service, standard: { id }, unitKey: homeOf(id), decision: 'move_on', studentIds: ['s1'] });
  }
  assert.deepEqual(sent.map(({ payload }) => [payload.standardId, payload.unitKey]), [['a', 'u1'], ['b', 'u2']]);
  assert.deepEqual(sent[0].payload.studentIds, ['s1']);
});

test('nothing is sent for a standard that is in no unit', async () => {
  const { sent, service } = setup();
  await assert.rejects(recordResponse({ ...base, service, standard: { id: 'c' }, unitKey: homeOf('c'), decision: 'move_on' }));
  assert.equal(sent.length, 0);
});

test('the same open round in another unit is reused, never saved twice', async () => {
  const { sent, service } = setup();
  const round = { id: 'old', standardId: 'a', unitKey: 'u9', status: 'open', decision: 'individual', studentIds: ['s2', 's1'], decisionNote: '' };
  const same = { ...base, service, cycles: [round], standard: { id: 'a' }, unitKey: 'u1', decision: 'individual', studentIds: ['s1', 's2'] };
  assert.deepEqual(await recordResponse(same), { cycle: round, created: false });
  assert.equal(sent.length, 0);

  const noted = await recordResponse({ ...same, note: ' Call home ' });
  assert.equal(noted.cycle.decisionNote, 'Call home');
  assert.deepEqual(sent, [{ cycleId: 'old', note: 'Call home', followUpDate: null }]);
});
