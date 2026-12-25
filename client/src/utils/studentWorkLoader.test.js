import assert from 'node:assert/strict';
import test from 'node:test';
import { createKeptLoader, fetchAllWork } from './studentWorkLoader.js';
import { changedSince, noteDataChange } from './dataChanges.js';

test('a new server answers with the whole list in one request', async () => {
  const calls = [];
  const list = await fetchAllWork(async (params) => {
    calls.push(params);
    return { view: 'all', items: [{ id: 'a' }], facets: { categories: [{ key: 'quiz' }] } };
  }, '2026-2027');
  assert.deepEqual(calls, [{ academicYear: '2026-2027', view: 'all', limit: 50 }]);
  assert.deepEqual(list, { items: [{ id: 'a' }], categories: [{ key: 'quiz' }], sourceErrors: [] });
});

test('an older server is read page by page, without repeats', async () => {
  const pages = { 1: ['a', 'b'], 2: ['b', 'c'], 3: ['d'] };
  const list = await fetchAllWork(async ({ page = 1 }) => ({
    items: pages[page].map((id) => ({ id })), pagination: { hasMore: page < 3 },
  }), '');
  assert.deepEqual(list.items.map(({ id }) => id), ['a', 'b', 'c', 'd']);
});

test('a list is asked for once, then again when old, changed or forced', async () => {
  let time = 1000; let calls = 0; let changedAt = 0;
  const loader = createKeptLoader({
    fetch: async () => { calls += 1; return calls; }, now: () => time, changedSince: (since) => changedAt >= since,
  });
  await Promise.all([loader.load('y'), loader.load('y')]);
  await loader.load('y');
  assert.equal(calls, 1);
  changedAt = time;
  time += 1;
  await loader.load('y');
  assert.equal(calls, 2);
  await loader.load('y', { force: true });
  assert.equal(calls, 3);
  time += 121000;
  await loader.load('y');
  assert.equal(calls, 4);
});

test('another person never sees the list, even when it arrives late', async () => {
  let person = 'one'; let finish;
  const loader = createKeptLoader({ fetch: () => new Promise((resolve) => { finish = resolve; }), scope: () => person });
  const late = loader.load('y');
  await Promise.resolve();
  person = 'two';
  finish('private');
  await late;
  assert.equal(loader.peek('y'), null);
  person = 'one';
  assert.equal(loader.peek('y'), null);
});

test('a failed request is not kept', async () => {
  let calls = 0;
  const loader = createKeptLoader({ fetch: async () => { calls += 1; if (calls === 1) throw new Error('down'); return 'ok'; } });
  await assert.rejects(loader.load('y'));
  assert.equal((await loader.load('y')).data, 'ok');
});

test('only a save that student lists show counts as a change', () => {
  const before = Date.now();
  noteDataChange({ method: 'get', url: '/x' });
  noteDataChange({ method: 'post', url: '/behavior/events' });
  assert.equal(changedSince(before), false);
  noteDataChange({ method: 'post', url: '/practice/attempts' });
  assert.equal(changedSince(before), true);
});
