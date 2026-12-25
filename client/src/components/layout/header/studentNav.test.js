import test from 'node:test';
import assert from 'node:assert/strict';
import { currentStudentLink } from './studentNav.js';

const at = (pathname, hash) => currentStudentLink({ pathname, hash });

test('each student page belongs to one of the four links', () => {
    assert.equal(at('/portal/dashboard'), 'home');
    assert.equal(at('/portal/dashboard', '#learn'), 'learn');
    for (const path of ['my-assignments', 'my-assignments/12', 'my-assignments/12/results', 'practice/12']) {
        assert.equal(at(`/portal/${path}`), 'work', path);
    }
    for (const path of ['my-skills', 'my-grades', 'grades/report/1', 'my-results', 'student-attendance']) {
        assert.equal(at(`/portal/${path}`), 'progress', path);
    }
    for (const path of [
        'reading', 'reading/view/1', 'writing/project/1', 'spelling/student', 'vocabulary/student',
        'map-test-prep/student', 'skillpath/play/1', 'games/journey', 'tutor/voice', 'plp', 'live-lessons/join',
    ]) {
        assert.equal(at(`/portal/${path}`), 'learn', path);
    }
});

test('other pages belong to no link, and a similar name does not match', () => {
    assert.equal(at('/portal/settings'), null);
    assert.equal(at('/portal/my-skillset'), null);
});
