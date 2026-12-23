import assert from 'node:assert/strict';
import test from 'node:test';
import { createSharedGet } from './sharedGet.js';

const deferred = () => {
    const calls = [];
    const get = (url, config) => new Promise((resolve, reject) => {
        calls.push({ url, config, resolve, reject });
    });
    return { calls, get };
};

test('identical requests at the same time share one network call', async () => {
    const { calls, get } = deferred();
    const shared = createSharedGet(get);
    const first = shared('/classes', { params: { year: 1 } });
    const second = shared('/classes', { params: { year: 1 } });
    shared('/classes', { params: { year: 2 } }).catch(() => {});
    assert.equal(calls.length, 2);
    calls[0].resolve('ok');
    assert.deepEqual(await Promise.all([first, second]), ['ok', 'ok']);
});

test('nothing is kept after the answer, also after a failure', async () => {
    const { calls, get } = deferred();
    const shared = createSharedGet(get);
    const failing = shared('/me');
    calls[0].reject(new Error('down'));
    await assert.rejects(failing, /down/);
    shared('/me');
    assert.equal(calls.length, 2);
});

test('another account and a write both start a new request', () => {
    const { calls, get } = deferred();
    let account = 'a';
    const shared = createSharedGet(get, () => account);
    shared('/me');
    account = 'b';
    shared('/me');
    assert.equal(calls.length, 2);
    shared.forget();
    shared('/me');
    assert.equal(calls.length, 3);
});
