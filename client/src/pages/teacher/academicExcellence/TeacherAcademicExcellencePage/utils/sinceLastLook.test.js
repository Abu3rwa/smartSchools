import test from 'node:test';
import assert from 'node:assert/strict';
import { SINCE_PARTS, buildSinceLastLook } from './sinceLastLook.js';

const at = (value) => new Date(value).toISOString();

const cell = (studentId, standardId, latestDate) => ({
  studentId,
  standardId,
  latest: latestDate ? { date: at(latestDate) } : null
});

test('only answers dated after the previous visit count as new', () => {
  const { parts } = buildSinceLastLook({
    previousAt: at('2026-12-10T08:00:00Z'),
    cells: [
      cell('s1', 'std1', '2026-12-10T09:00:00Z'),
      cell('s2', 'std1', '2026-12-09T09:00:00Z'),
      cell('s1', 'std2', '2026-12-09T09:00:00Z'),
      cell('s2', 'std3', '2026-12-11T09:00:00Z')
    ],
    cycles: []
  });
  assert.deepEqual(parts, [{
    part: SINCE_PARTS.NEW_ANSWERS,
    standardIds: ['std1', 'std3'],
    count: 2
  }]);
});

test('without a previous visit the time-scoped parts stay out', () => {
  const { parts } = buildSinceLastLook({
    previousAt: null,
    cells: [cell('s1', 'std1', '2026-12-11T09:00:00Z')],
    cycles: []
  });
  assert.deepEqual(parts, []);
});

test('met after support needs a submitted round outcome and new evidence', () => {
  const previousAt = at('2026-12-10T08:00:00Z');
  const { parts } = buildSinceLastLook({
    previousAt,
    cells: [
      cell('s1', 'std1', '2026-12-11T09:00:00Z'),
      cell('s2', 'std1', '2026-12-09T09:00:00Z')
    ],
    cycles: [{
      standardId: 'std1',
      status: 'open',
      outcomes: {
        readyToClose: false,
        students: [
          { studentId: 's1', outcome: 'met_after_support', recheckSubmitted: true },
          { studentId: 's2', outcome: 'met_after_support', recheckSubmitted: true }
        ]
      }
    }]
  });
  assert.deepEqual(parts, [
    {
      part: SINCE_PARTS.NEW_ANSWERS,
      standardIds: ['std1'],
      count: 1
    },
    {
      part: SINCE_PARTS.MET_AFTER_SUPPORT,
      standardIds: ['std1'],
      count: 1
    }
  ]);
});

test('ready to close is a current state and shows even without a previous visit', () => {
  const { parts } = buildSinceLastLook({
    previousAt: null,
    cells: [],
    cycles: [
      { standardId: 'std1', status: 'open', outcomes: { readyToClose: true } },
      { standardId: 'std2', status: 'closed', outcomes: { readyToClose: true } },
      { standardId: 'std3', status: 'open', outcomes: { readyToClose: false } }
    ]
  });
  assert.deepEqual(parts, [{
    part: SINCE_PARTS.READY_TO_CLOSE,
    standardIds: ['std1'],
    count: 1
  }]);
});

test('parts keep the order new answers, met after support, ready to close', () => {
  const { parts } = buildSinceLastLook({
    previousAt: at('2026-12-10T08:00:00Z'),
    cells: [
      cell('s1', 'std2', '2026-12-11T09:00:00Z'),
      cell('s1', 'std1', '2026-12-11T10:00:00Z')
    ],
    cycles: [
      {
        standardId: 'std1',
        status: 'open',
        outcomes: {
          readyToClose: true,
          students: [{ studentId: 's1', outcome: 'met_after_support' }]
        }
      }
    ]
  });
  assert.deepEqual(parts.map((part) => part.part), [
    SINCE_PARTS.NEW_ANSWERS,
    SINCE_PARTS.MET_AFTER_SUPPORT,
    SINCE_PARTS.READY_TO_CLOSE
  ]);
  assert.deepEqual(parts[0].standardIds, ['std2', 'std1']);
  assert.deepEqual(parts[1].standardIds, ['std1']);
  assert.deepEqual(parts[2].standardIds, ['std1']);
});
