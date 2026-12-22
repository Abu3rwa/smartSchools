import test from 'node:test';
import assert from 'node:assert/strict';

import { formatStandardName } from './standardLabel.js';

test('students see the skill in words, never the code', () => {
  assert.equal(formatStandardName({ code: 'ELA.5.B', name: 'Characters', description: 'Compare two characters' }), 'Compare two characters');
  assert.equal(formatStandardName({ code: 'ELA.5.B', name: 'Characters', description: 'ela.5.b' }), 'Characters');
});

test('a standard with only a code shows nothing', () => {
  assert.equal(formatStandardName({ code: 'ELA.5.B', name: 'ELA.5.B' }), '');
  assert.equal(formatStandardName(null), '');
});
