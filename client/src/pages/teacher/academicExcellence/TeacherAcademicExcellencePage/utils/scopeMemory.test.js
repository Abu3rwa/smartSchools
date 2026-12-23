import assert from 'node:assert/strict';
import test, { beforeEach } from 'node:test';
import { readScopeMemory, resolveScope, saveScopeMemory, subjectForClass } from './scopeMemory.js';

const store = new Map();
globalThis.window = {
  localStorage: {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value))
  }
};
beforeEach(() => store.clear());

const pairs = [
  { classId: 'c4', subjectId: 'eng' },
  { classId: 'c5', subjectId: 'eng' },
  { classId: 'c5', subjectId: 'sci' },
  { classId: 'c6', subjectId: 'eng' },
  { classId: 'c6', subjectId: 'sci' }
];

test('the class and subject in the URL win over the saved choice', () => {
  saveScopeMemory('t1', 'c6', 'sci');
  const scope = resolveScope({ pairs, pickedClassId: 'c5', pickedSubjectId: 'eng', memory: readScopeMemory('t1') });
  assert.deepEqual(scope, { classId: 'c5', subjectId: 'eng' });
});

test('without a URL the saved class and subject come back', () => {
  saveScopeMemory('t1', 'c5', 'sci');
  assert.deepEqual(resolveScope({ pairs, memory: readScopeMemory('t1') }), { classId: 'c5', subjectId: 'sci' });
});

test('a link naming only a class uses that class\'s last subject', () => {
  saveScopeMemory('t1', 'c6', 'sci');
  saveScopeMemory('t1', 'c4', 'eng');
  const scope = resolveScope({ pairs, pickedClassId: 'c6', memory: readScopeMemory('t1') });
  assert.deepEqual(scope, { classId: 'c6', subjectId: 'sci' });
});

test('a removed class or subject falls back to the first one', () => {
  saveScopeMemory('t1', 'gone', 'sci');
  assert.deepEqual(resolveScope({ pairs, memory: readScopeMemory('t1') }), { classId: 'c4', subjectId: 'eng' });
  saveScopeMemory('t1', 'c4', 'sci');
  assert.deepEqual(resolveScope({ pairs, memory: readScopeMemory('t1') }), { classId: 'c4', subjectId: 'eng' });
});

test('two users on one device keep separate choices, and no user reads nothing', () => {
  saveScopeMemory('t1', 'c5', 'sci');
  saveScopeMemory('t2', 'c6', 'eng');
  assert.equal(readScopeMemory('t1').classId, 'c5');
  assert.equal(readScopeMemory('t2').classId, 'c6');
  assert.deepEqual(readScopeMemory(''), { classId: '', subjects: {} });
  saveScopeMemory('', 'c4', 'eng');
  assert.equal(store.size, 2);
});

test('switching class takes its last subject, then the current one, then the first', () => {
  saveScopeMemory('t1', 'c6', 'sci');
  saveScopeMemory('t1', 'c5', 'eng');
  const { subjects } = readScopeMemory('t1');
  assert.equal(subjectForClass(pairs, 'c6', subjects.c6, 'eng'), 'sci');
  assert.equal(subjectForClass(pairs, 'c5', undefined, 'sci'), 'sci');
  assert.equal(subjectForClass(pairs, 'c4', undefined, 'sci'), 'eng');
});

test('unreadable storage is treated as nothing saved', () => {
  store.set('academicExcellence.scope.v1.t1', '{not json');
  assert.deepEqual(readScopeMemory('t1'), { classId: '', subjects: {} });
});
