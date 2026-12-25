import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../../App.jsx', import.meta.url), 'utf8');

const redirectOf = (path) => app
    .split(/<Route\s+/)
    .find((route) => route.startsWith(`path="${path}"`))
    ?.match(/<Navigate to="([^"]+)" replace \/>/)?.[1];

test('old student addresses open the page that replaced them', () => {
    assert.equal(redirectOf('practice'), '/portal/my-assignments');
    assert.equal(redirectOf('practice/sb-results'), '/portal/my-results');
    assert.equal(redirectOf('social-studies/*'), '/portal/my-assignments');
    assert.equal(redirectOf('plp/my-tasks'), '/portal/plp?tab=my-tasks');
});

test('the results page is for students and has its own address', () => {
    const route = app.split(/<Route\s+/).find((part) => part.startsWith('path="my-results"'));
    assert.match(route, /<RoleRoute roles=\{\["student"\]\}>\s*<PracticeAssessmentResultsPage \/>/);
});

test('the results redirect comes before the practice page with an id', () => {
    assert.ok(app.indexOf('path="practice/sb-results"') < app.indexOf('path="practice/:assignmentId"'));
});
