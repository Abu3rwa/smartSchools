import test from 'node:test';
import assert from 'node:assert/strict';

import { pageParams, withoutTarget } from './pageLink.js';

const scope = { classId: 'c1', subjectId: 's1' };

test('an old link with a unit opens the same class, standard and student without it', () => {
  for (const unitKey of ['unit-3', 'removed-unit', '__all__']) {
    const link = new URLSearchParams({ classId: 'c1', subjectId: 's1', unitKey, standardId: 'd1', studentId: 'p1', academicYear: '2026-2027' });
    const next = pageParams(link, scope);
    assert.equal(next.has('unitKey'), false);
    assert.deepEqual(['classId', 'subjectId', 'standardId', 'studentId', 'academicYear'].map((key) => next.get(key)), ['c1', 's1', 'd1', 'p1', '2026-2027']);
    assert.equal(pageParams(next, scope), next, 'nothing left to change');
  }
});

test('a linked standard and student are opened once', () => {
  const next = withoutTarget(new URLSearchParams({ classId: 'c1', subjectId: 's1', standardId: 'd1', studentId: 'p1' }));
  assert.equal(String(next), 'classId=c1&subjectId=s1');
});
