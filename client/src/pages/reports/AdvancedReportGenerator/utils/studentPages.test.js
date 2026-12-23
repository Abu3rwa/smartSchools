import test from 'node:test';
import assert from 'node:assert/strict';
import { appendStudents, hasMoreStudents, studentListParams } from './studentPages.js';

test('the search text reaches the server trimmed, with the class filter and page', () => {
  assert.deepEqual(studentListParams({ term: '  Test ', classId: 'c1', page: 2 }), {
    fields: 'picker', limit: 20, page: 2, search: 'Test', classId: 'c1'
  });
});

test('an empty search asks for the plain first page', () => {
  assert.deepEqual(studentListParams({ term: '   ' }), { fields: 'picker', limit: 20, page: 1 });
});

test('students beyond the first page stay reachable and never repeat', () => {
  assert.equal(hasMoreStudents({ page: 1, pages: 3 }), true);
  assert.equal(hasMoreStudents({ page: 3, pages: 3 }), false);
  assert.equal(hasMoreStudents(undefined), false);
  const merged = appendStudents([{ _id: 'a' }, { _id: 'b' }], [{ _id: 'b' }, { _id: 'c' }]);
  assert.deepEqual(merged.map((student) => student._id), ['a', 'b', 'c']);
});
