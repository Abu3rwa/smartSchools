import test from 'node:test';
import assert from 'node:assert/strict';

import { lessonParticipants } from './lessonParticipants.js';

test('a lesson made for some students starts with those students', () => {
    const lesson = { classId: 'class-1', participantIds: ['u1', 'u2'] };
    assert.deepEqual(lessonParticipants(lesson, 'class-1'), ['u1', 'u2']);
    assert.equal(lessonParticipants(lesson, 'class-2'), null, 'they belong to the lesson\'s own class');
});

test('every other lesson starts for the whole class', () => {
    assert.equal(lessonParticipants({ classId: 'class-1' }, 'class-1'), null);
    assert.equal(lessonParticipants({ classId: { _id: 'class-1' }, participantIds: [] }, 'class-1'), null);
});
