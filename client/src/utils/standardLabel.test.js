import test from 'node:test';
import assert from 'node:assert/strict';

import { formatStandardName, formatStandardTitle } from './standardLabel.js';

test('students see the skill in words, never the code', () => {
  assert.equal(formatStandardName({ code: 'ELA.5.B', name: 'Characters', description: 'Compare two characters' }), 'Compare two characters');
  assert.equal(formatStandardName({ code: 'ELA.5.B', name: 'Characters', description: 'ela.5.b' }), 'Characters');
});

test('a chosen standard shows its code and name, and nothing when neither is known', () => {
  assert.equal(formatStandardTitle({ code: 'ELA.5.L.1.A', name: 'Conjunctions' }), 'ELA.5.L.1.A · Conjunctions');
  assert.equal(formatStandardTitle({ code: 'ELA.5.L.1.A', name: 'ELA.5.L.1.A' }), 'ELA.5.L.1.A');
  assert.equal(formatStandardTitle({ _id: '6ad88a94f7f058f36d91cec9' }), '');
});

test('a standard with only a code shows nothing', () => {
  assert.equal(formatStandardName({ code: 'ELA.5.B', name: 'ELA.5.B' }), '');
  assert.equal(formatStandardName(null), '');
});
