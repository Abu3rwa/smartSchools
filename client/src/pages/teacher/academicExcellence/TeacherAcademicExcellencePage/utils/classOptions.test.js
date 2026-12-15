import test from 'node:test';
import assert from 'node:assert/strict';
import { buildClassOptions, filterClassPairsByYear } from './classOptions.js';

test('unique class names keep their plain label', () => {
  const options = buildClassOptions([
    { classId: 'c1', className: 'Grade 5-T', academicYear: '2026-2027' },
    { classId: 'c2', className: 'Grade 5-Z', academicYear: '2026-2027' }
  ]);

  assert.deepEqual(options.map((option) => option.label), ['Grade 5-T', 'Grade 5-Z']);
});

test('duplicate class names are told apart by academic year', () => {
  const options = buildClassOptions([
    { classId: '69c25791aaaaaaaaaaa7d1', className: 'Grade 5-R', academicYear: '2025-2026' },
    { classId: '69905d095a92ffed6dc078bb', className: 'Grade 5-R', academicYear: '2026-2027' }
  ]);

  assert.deepEqual(options.map((option) => option.label), [
    'Grade 5-R · 2025-2026',
    'Grade 5-R · 2026-2027'
  ]);
  assert.equal(new Set(options.map((option) => option.label)).size, 2);
});

test('duplicate names in the same year fall back to the class id ending', () => {
  const options = buildClassOptions([
    { classId: '69c25791aaaaaaaaaaa7d1', className: 'Grade 5-R', academicYear: '2026-2027' },
    { classId: '69905d095a92ffed6dc078bb', className: 'Grade 5-R', academicYear: '2026-2027' }
  ]);

  assert.deepEqual(options.map((option) => option.label), [
    'Grade 5-R · 2026-2027 · …a7d1',
    'Grade 5-R · 2026-2027 · …78bb'
  ]);
});

test('a missing year still yields distinct labels when only one record has a year', () => {
  const options = buildClassOptions([
    { classId: 'aaaa1111', className: 'Grade 5-R', academicYear: '' },
    { classId: 'bbbb2222', className: 'Grade 5-R', academicYear: '2026-2027' }
  ]);

  assert.deepEqual(options.map((option) => option.label), [
    'Grade 5-R',
    'Grade 5-R · 2026-2027'
  ]);
});

test('one class listed under several subjects appears once', () => {
  const options = buildClassOptions([
    { classId: 'c1', className: 'Grade 5-R', subjectId: 's1', academicYear: '2026-2027' },
    { classId: 'c1', className: 'Grade 5-R', subjectId: 's2', academicYear: '2026-2027' }
  ]);

  assert.equal(options.length, 1);
  assert.equal(options[0].label, 'Grade 5-R');
});

test('a class without a name falls back to its id', () => {
  const options = buildClassOptions([{ classId: 'abc123', className: '' }]);

  assert.deepEqual(options, [{ id: 'abc123', name: 'abc123', label: 'abc123' }]);
});

test('only classes from the current academic year are kept', () => {
  const pairs = [
    { classId: 'old', className: 'Grade 5-R', academicYear: '2025-2026', subjectId: 's1' },
    { classId: 'cur', className: 'Grade 5-R', academicYear: '2026-2027', subjectId: 's1' }
  ];

  const kept = filterClassPairsByYear(pairs, '2026-2027');

  assert.deepEqual(kept.map((pair) => pair.classId), ['cur']);
  assert.deepEqual(buildClassOptions(kept).map((option) => option.label), ['Grade 5-R']);
});

test('without a known academic year no class is hidden', () => {
  const pairs = [
    { classId: 'a', className: 'Grade 5-R', academicYear: '2025-2026' },
    { classId: 'b', className: 'Grade 5-R', academicYear: '2026-2027' }
  ];

  assert.equal(filterClassPairsByYear(pairs, '').length, 2);
});
