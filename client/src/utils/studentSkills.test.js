import assert from 'node:assert/strict';
import test from 'node:test';
import { levelKey, levelSteps, readSkills } from './studentSkills.js';

test('level words match the report on every scale', () => {
  const words = (count) => Array.from({ length: count }, (_, index) => levelKey(index + 1, count));
  assert.deepEqual(words(3), ['beginning', 'developing', 'meets']);
  assert.deepEqual(words(4), ['beginning', 'developing', 'meets', 'exceeds']);
  assert.deepEqual(words(5), ['beginning', 'developing', 'developing', 'meets', 'exceeds']);
  assert.deepEqual(levelSteps(2, 4), [true, true, false, false]);
});

test('an older server means no levels yet; other failures stay errors', async () => {
  const fail = (status) => () => Promise.reject(Object.assign(new Error('x'), { response: { status } }));
  assert.deepEqual((await readSkills(fail(404))).skills, []);
  await assert.rejects(readSkills(fail(500)));
  assert.equal((await readSkills(async () => ({ levelCount: 5 }))).levelCount, 5);
});
