import test from 'node:test';
import assert from 'node:assert/strict';

import { hasResults } from './groupingHelpers.js';

test('a standard has results once one student has a status, not when everyone is waiting', () => {
    assert.equal(hasResults({ counts: { below: 1, approaching: 0, proficient: 0, advanced: 0, notStarted: 1 } }), true);
    assert.equal(hasResults({ counts: { below: 0, approaching: 0, proficient: 0, advanced: 0, notStarted: 2 } }), false);
    assert.equal(hasResults({}), false);
});
