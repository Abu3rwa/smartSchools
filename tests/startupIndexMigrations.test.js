import test from 'node:test';
import assert from 'node:assert/strict';

import logger from '../utils/logger.js';
import { runStartupIndexMigrations } from '../config/db.js';

test('one failing startup index fix does not stop the others or the server', async (t) => {
    t.mock.method(logger, 'error', () => {});
    const ran = [];
    async function firstFix() { ran.push('first'); }
    async function duplicateDataFix() { throw new Error('E11000 duplicate key'); }
    async function lastFix() { ran.push('last'); }

    const failed = await runStartupIndexMigrations([firstFix, duplicateDataFix, lastFix]);

    assert.deepEqual(ran, ['first', 'last']);
    assert.deepEqual(failed, ['duplicateDataFix']);
});
