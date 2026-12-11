import assert from 'node:assert/strict';
import process from 'node:process';
import test from 'node:test';

process.env.CLIENT_URL = 'https://smile3-8c8c5.web.app';
process.env.ALLOWED_ORIGINS = 'https://classhope.web.app, https://portal.example.org';
process.env.FRONTEND_URL = 'https://front.example.org';
delete process.env.FIREBASE_PROJECT_ID;
delete process.env.FIREBASE_HOSTING_SITES;

const {
    allowedOrigins,
    clientRedirectOrigins,
    isAllowedRequestOrigin,
} = await import('../utils/requestOrigins.js');

test('non-browser requests without an Origin header are allowed', () => {
    assert.equal(isAllowedRequestOrigin(undefined), true);
    assert.equal(isAllowedRequestOrigin(''), true);
});

test('every Firebase hosting site in the project is allowed', () => {
    assert.equal(isAllowedRequestOrigin('https://smile3-8c8c5.web.app'), true);
    assert.equal(isAllowedRequestOrigin('https://smile3-8c8c5.firebaseapp.com'), true);
    assert.equal(isAllowedRequestOrigin('https://classhope.web.app'), true);
    assert.equal(isAllowedRequestOrigin('https://classhope.firebaseapp.com'), true);
});

test('configured origins are allowed and unknown origins are rejected', () => {
    assert.equal(allowedOrigins.includes('https://portal.example.org'), true);
    assert.equal(isAllowedRequestOrigin('https://portal.example.org'), true);
    assert.equal(isAllowedRequestOrigin('http://localhost:5173'), true);
    assert.equal(isAllowedRequestOrigin('https://evil.example.net'), false);
});

test('the OAuth return allowlist covers hosting sites, configured and legacy origins', () => {
    for (const origin of [
        'https://classhope.web.app',
        'https://smile3-8c8c5.web.app',
        'https://portal.example.org',
        'https://front.example.org',
        'https://schoolworkso.onrender.com',
    ]) {
        assert.equal(clientRedirectOrigins.includes(origin), true, origin);
    }
});
