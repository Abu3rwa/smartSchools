import test from 'node:test';
import assert from 'node:assert/strict';

import { formatSkillUnderTitle, formatStandardName, formatStandardTitle, formatStudentTitle } from './standardLabel.js';

test('students see the short skill name, never the code or the long description', () => {
  assert.equal(formatStandardName({ code: 'ELA.5.B', name: 'Characters', description: 'Compare two characters' }), 'Characters');
  assert.equal(formatStandardName({ code: 'ELA.5.B', name: 'ela.5.b', description: 'Compare two characters' }), '');
});

test('a title loses the code, and the skill is not repeated under it', () => {
  const standard = { code: 'ELA.5.L.1.A', name: 'Conjunctions' };
  assert.equal(formatStudentTitle('ELA.5.L.1.A: Joining words', standard), 'Joining words');
  assert.equal(formatStudentTitle('Joining words (ela.5.l.1.a)', standard), 'Joining words');
  assert.equal(formatStudentTitle('كلمات الربط', standard), 'كلمات الربط');
  assert.equal(formatSkillUnderTitle('Practice: conjunctions - 5-R', standard), '');
  assert.equal(formatSkillUnderTitle('Joining words', standard), 'Conjunctions');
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
