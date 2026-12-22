import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';

import { clearTeacherSummaryAfterWrite, teacherSummaryCache } from '../services/curriculumLoop/teacherSummaryCache.js';

const summary = { academicYear: '2026-2027', classes: [] };

const cachedAfter = ({ method, statusCode, userId = 'user-1' }) => {
    const owner = { schoolId: 'school-1', user: { _id: 'user-1' } };
    teacherSummaryCache.write(owner, summary);
    const res = Object.assign(new EventEmitter(), { statusCode });
    let continued = false;
    clearTeacherSummaryAfterWrite({ method, schoolId: 'school-1', user: { _id: userId } }, res, () => { continued = true; });
    assert.equal(continued, true);
    res.emit('finish');
    return teacherSummaryCache.read(owner, summary.academicYear) !== null;
};

test('a successful write clears only that teacher\'s summary', () => {
    assert.equal(cachedAfter({ method: 'POST', statusCode: 201 }), false);
    assert.equal(cachedAfter({ method: 'POST', statusCode: 201, userId: 'user-2' }), true);
});

test('reads and failed writes keep it', () => {
    assert.equal(cachedAfter({ method: 'GET', statusCode: 200 }), true);
    assert.equal(cachedAfter({ method: 'PATCH', statusCode: 409 }), true);
});
