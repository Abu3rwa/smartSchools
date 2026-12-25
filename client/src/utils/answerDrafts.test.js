import assert from 'node:assert/strict';
import test from 'node:test';
import { clearAllDrafts, clearDraft, readDraft, writeDraft } from './answerDrafts.js';

const memory = () => {
  const rows = new Map();
  return {
    get length() { return rows.size; },
    key: (index) => [...rows.keys()][index] ?? null,
    getItem: (key) => rows.get(key) ?? null,
    setItem: (key, value) => { rows.set(key, value); },
    removeItem: (key) => { rows.delete(key); },
  };
};

test('a draft comes back for the same student and attempt only', () => {
  const storage = memory();
  const place = { studentId: 's1', attemptId: 'a1' };
  for (const value of ['half an answer', ['A', 'C'], [{ left: 'x', right: 'y' }]]) {
    writeDraft(place, value, storage);
    assert.deepEqual(readDraft(place, storage), value);
  }
  assert.equal(readDraft({ studentId: 's2', attemptId: 'a1' }, storage), null);
  assert.equal(readDraft({ studentId: 's1', attemptId: 'a2' }, storage), null);
  clearDraft(place, storage);
  assert.equal(storage.length, 0);
});

test('a draft for a question without an attempt fits only that question', () => {
  const storage = memory();
  const place = { studentId: 's1', attemptId: 'next-1', question: 'Two' };
  writeDraft(place, 'B', storage);
  assert.equal(readDraft(place, storage), 'B');
  assert.equal(readDraft({ ...place, question: 'Three' }, storage), null);
});

test('logging out removes every draft and nothing else', () => {
  const storage = memory();
  storage.setItem('theme', 'dark');
  writeDraft({ studentId: 's1', attemptId: 'a1' }, 'x', storage);
  writeDraft({ studentId: 's2', attemptId: 'a2' }, 'y', storage);
  clearAllDrafts(storage);
  assert.deepEqual([storage.length, storage.getItem('theme')], [1, 'dark']);
});

test('blocked storage never breaks answering', () => {
  const blocked = { get length() { throw new Error('no'); }, getItem() { throw new Error('no'); }, setItem() { throw new Error('no'); }, removeItem() { throw new Error('no'); } };
  writeDraft({ studentId: 's', attemptId: 'a' }, 'x', blocked);
  assert.equal(readDraft({ studentId: 's', attemptId: 'a' }, blocked), null);
  clearAllDrafts(blocked);
});
