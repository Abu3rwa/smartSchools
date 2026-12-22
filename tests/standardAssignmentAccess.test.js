import test from 'node:test';
import assert from 'node:assert/strict';

import {
    canOpenOwnPractice,
    notifiesWhenCreated,
    opensWhenCreated,
    staysOpenAfterEdit
} from '../services/standardAssignmentAccess.js';
import { buildDefaultAssignmentTitle } from '../services/standardAssignmentService.js';

const practice = { practiceConfig: { sessionType: 'practice' } };
const assessment = { practiceConfig: { sessionType: 'assessment' } };

test('practice with the teacher\'s own questions opens at once; an assessment still waits', () => {
    assert.equal(opensWhenCreated({ sessionType: 'practice', hasTeacherQuestions: true }), true);
    assert.equal(opensWhenCreated({ sessionType: 'homework', hasTeacherQuestions: true }), true);
    assert.equal(opensWhenCreated({ sessionType: 'practice', hasTeacherQuestions: false }), false);
    assert.equal(opensWhenCreated({ sessionType: 'assessment', hasTeacherQuestions: true }), false);
    assert.equal(opensWhenCreated({ sessionType: 'assessment', generalTest: true, hasTeacherQuestions: true }), true);
});

test('nobody is told about a practice that is still closed', () => {
    assert.equal(notifiesWhenCreated({ sessionType: 'practice', opens: false }), false);
    assert.equal(notifiesWhenCreated({ sessionType: 'practice', opens: true }), true);
    assert.equal(notifiesWhenCreated({ sessionType: 'assessment', opens: false }), true);
});

test('a teacher opens only their own practice', () => {
    const user = { role: 'teacher' };
    assert.equal(canOpenOwnPractice({ user, assignment: practice, ownsAssignment: true }), true);
    assert.equal(canOpenOwnPractice({ user, assignment: practice, ownsAssignment: false }), false);
    assert.equal(canOpenOwnPractice({ user, assignment: assessment, ownsAssignment: true }), false);
    assert.equal(canOpenOwnPractice({ user: { role: 'student' }, assignment: practice, ownsAssignment: true }), false);
});

test('editing an open practice keeps it open; an edited assessment goes back to review', () => {
    assert.equal(staysOpenAfterEdit({ assignment: practice, pool: { status: 'published' } }), true);
    assert.equal(staysOpenAfterEdit({ assignment: practice, pool: { status: 'draft' } }), false);
    assert.equal(staysOpenAfterEdit({ assignment: assessment, pool: { status: 'published' } }), false);
});

test('the automatic title is in plain words, without the standard code', () => {
    const title = buildDefaultAssignmentTitle({
        standard: { code: 'ELA.5.L.2.B', name: 'Commas after introductions' },
        classDoc: { name: '5-R' },
        sessionType: 'homework'
    });
    assert.equal(title, 'Commas after introductions - 5-R (homework)');
});
