import test from 'node:test';
import assert from 'node:assert/strict';

import {
    COLLECTOR_TIMEOUT_MS,
    withCollectorTimeout
} from '../services/reportEvidence/index.js';

test('a collector that answers in time keeps its result', async () => {
    const result = await withCollectorTimeout(Promise.resolve({ recordCount: 3 }), 'grades', 50);
    assert.deepEqual(result, { recordCount: 3 });
});

test('a collector that never answers fails at the deadline', async () => {
    const startedAt = Date.now();
    await assert.rejects(
        withCollectorTimeout(new Promise(() => {}), 'attendance', 20),
        /attendance source did not answer within 0 s/
    );
    assert.ok(Date.now() - startedAt < 1000);
});

test('a collector that rejects keeps its own error', async () => {
    await assert.rejects(
        withCollectorTimeout(Promise.reject(new Error('database offline')), 'behavior', 50),
        /database offline/
    );
});

test('the default deadline is ten seconds', () => {
    assert.equal(COLLECTOR_TIMEOUT_MS, 10000);
});
