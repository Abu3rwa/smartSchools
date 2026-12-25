import assert from 'node:assert/strict';
import test from 'node:test';
import { setImmediate } from 'node:timers';
import { createDraftStore } from './draftStore.js';

const KEY = 'student-1|reading-1';
const settle = () => new Promise((resolve) => { setImmediate(resolve); });

/** A server whose replies the test releases by hand, so slow saves are exact. */
const slowServer = () => {
  const calls = [];
  const save = (body) => new Promise((resolve, reject) => {
    calls.push({ body, resolve, reject });
  });
  return { calls, save };
};

const setup = (t, options = {}) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const server = slowServer();
  const store = createDraftStore({ save: server.save, ...options });
  const statuses = [];
  store.subscribe(KEY, (status) => statuses.push(status));
  const answer = (answers, key = KEY, assignmentId = 'reading-1') => (
    store.queue(key, { assignmentId, textId: `${assignmentId}-text`, answers })
  );
  return { store, statuses, answer, calls: server.calls, tick: (ms) => t.mock.timers.tick(ms) };
};

test('several quick answers become one save', async (t) => {
  const { answer, calls, statuses, tick } = setup(t);
  answer({ q1: '0' });
  tick(1000);
  answer({ q1: '0', q2: '1' });
  tick(1499);
  assert.equal(calls.length, 0);
  tick(1);
  assert.deepEqual(calls.map((call) => call.body.answers), [{ q1: '0', q2: '1' }]);
  calls[0].resolve();
  await settle();
  assert.equal(statuses.at(-1), 'saved');
});

test('an answer given during a slow save is still sent, and "saved" waits for it', async (t) => {
  const { answer, calls, statuses, tick } = setup(t);
  answer({ q1: '0' });
  tick(1500);
  answer({ q1: '0', q2: '1' });
  calls[0].resolve();
  await settle();
  assert.notEqual(statuses.at(-1), 'saved');
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[1].body.answers, { q1: '0', q2: '1' });
  calls[1].resolve();
  await settle();
  assert.equal(statuses.at(-1), 'saved');
  tick(5000);
  await settle();
  assert.equal(calls.length, 2);
});

test('saves never overlap, so an older one cannot land last', async (t) => {
  const { store, answer, calls, tick } = setup(t);
  answer({ q1: '0' });
  tick(1500);
  answer({ q1: '1' });
  store.flush(KEY);
  store.flush(KEY);
  assert.equal(calls.length, 1);
  calls[0].resolve();
  await settle();
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[1].body.answers, { q1: '1' });
});

test('leaving sends the last answers once, to the reading they belong to', async (t) => {
  const { store, answer, calls, tick } = setup(t);
  answer({ q1: '0' });
  answer({ z9: '3' }, 'student-1|reading-2', 'reading-2');
  store.flush(KEY);
  store.flush('student-1|reading-2');
  assert.deepEqual(calls.map((call) => call.body), [
    { assignmentId: 'reading-1', textId: 'reading-1-text', answers: { q1: '0' } },
    { assignmentId: 'reading-2', textId: 'reading-2-text', answers: { z9: '3' } },
  ]);
  calls.forEach((call) => call.resolve());
  await settle();
  tick(5000);
  store.flush(KEY);
  await settle();
  assert.equal(calls.length, 2);
});

test('reopening before the save arrives gives the answers back', async (t) => {
  let clock = 100;
  const { store, answer, calls } = setup(t, { now: () => clock });
  answer({ q1: '0', q2: '1' });
  store.flush(KEY);
  const loadStarted = 150;
  assert.deepEqual(store.newerThan(KEY, loadStarted), { q1: '0', q2: '1' });

  // The save ends while the page is loading; that page may still miss it.
  clock = 200;
  calls[0].resolve();
  await settle();
  assert.deepEqual(store.newerThan(KEY, loadStarted), { q1: '0', q2: '1' });

  // A load that starts later gets the saved answers from the server.
  assert.equal(store.newerThan(KEY, 300), null);
});

test('one student never sees the answers of another on the same Chromebook', (t) => {
  const { store, answer } = setup(t);
  answer({ q1: '0' });
  assert.equal(store.newerThan('student-2|reading-1', 0), null);
});

test('a failed save keeps the answers and can be sent again', async (t) => {
  const { store, answer, calls, statuses, tick } = setup(t);
  answer({ q1: '0' });
  tick(1500);
  calls[0].reject(new Error('offline'));
  await settle();
  assert.equal(statuses.at(-1), 'failed');
  assert.deepEqual(store.newerThan(KEY, 999999), { q1: '0' });
  store.flush(KEY);
  assert.equal(calls.length, 2);
  calls[1].resolve();
  await settle();
  assert.equal(statuses.at(-1), 'saved');
});

test('nothing is sent after the answers are submitted', async (t) => {
  const { store, answer, calls, statuses, tick } = setup(t);
  answer({ q1: '0' });
  await store.hold(KEY);
  tick(5000);
  store.flush(KEY);
  assert.equal(calls.length, 0);
  store.close(KEY);
  store.flush(KEY);
  tick(5000);
  await settle();
  assert.equal(calls.length, 0);
  assert.equal(statuses.at(-1), 'idle');
  assert.equal(store.newerThan(KEY, 0), null);
});

test('submitting waits for a save under way, but not for ever', async (t) => {
  const { store, answer, calls, tick } = setup(t);
  answer({ q1: '0' });
  tick(1500);
  answer({ q1: '0', q2: '1' });
  let ready = false;
  const held = store.hold(KEY).then(() => { ready = true; });
  await settle();
  assert.equal(ready, false);
  tick(4000);
  await held;
  assert.equal(ready, true);
  store.close(KEY);
  calls[0].resolve();
  await settle();
  assert.equal(calls.length, 1);
});

test('a submit that fails goes back to saving', async (t) => {
  const { store, answer, calls } = setup(t);
  answer({ q1: '0' });
  await store.hold(KEY);
  store.release(KEY);
  await settle();
  assert.deepEqual(calls.map((call) => call.body.answers), [{ q1: '0' }]);
});

test('answers already submitted in another tab stop the saving', async (t) => {
  const { store, answer, calls, statuses, tick } = setup(t, {
    isFinished: (error) => error.code === 'SUBMITTED',
  });
  answer({ q1: '0' });
  tick(1500);
  calls[0].reject(Object.assign(new Error('done'), { code: 'SUBMITTED' }));
  await settle();
  assert.equal(statuses.at(-1), 'idle');
  store.flush(KEY);
  assert.equal(calls.length, 1);
});
