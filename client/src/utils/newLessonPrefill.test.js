import assert from 'node:assert/strict';
import test from 'node:test';

import { buildNewLessonQuery, readNewLessonParams } from './newLessonPrefill.js';

const classId = '65f000000000000000000002';
const subjectId = '65f000000000000000000003';

test('a new lesson link fills in the class, subject and day', () => {
    const query = buildNewLessonQuery({ classId, subjectId, date: '2026-12-22' });
    assert.deepEqual(readNewLessonParams(new URLSearchParams(query)), {
        active: true,
        formData: { classId, subjectId, date: '2026-12-22' }
    });
});

test('ordinary visits, broken ids and broken dates do not prefill a lesson', () => {
    assert.equal(readNewLessonParams(new URLSearchParams()).active, false);
    assert.equal(readNewLessonParams(new URLSearchParams(`newLesson=1&classId=x&subjectId=${subjectId}`)).active, false);
    const noDate = readNewLessonParams(new URLSearchParams(`newLesson=1&classId=${classId}&subjectId=${subjectId}&date=soon`));
    assert.equal('date' in noDate.formData, false);
});
