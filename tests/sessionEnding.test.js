import test from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';

import User from '../models/User.js';
import { protect } from '../middleware/auth.js';
import { isIssuedBeforeSessionsEnded, isRefreshTokenPayload } from '../utils/accessTokenPolicy.js';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-that-is-long-enough-for-hs256-signing';

const userId = new mongoose.Types.ObjectId();

const runProtect = (token, user) => new Promise((resolve) => {
    const res = {
        statusCode: 200,
        status(code) { this.statusCode = code; return this; },
        json(body) { this.body = body; resolve({ status: this.statusCode, body, passed: false }); return this; }
    };
    const query = {
        select() { return this; },
        populate() { return this; },
        setOptions: async () => user
    };
    User.findById = () => query;
    protect({ headers: { authorization: `Bearer ${token}` }, originalUrl: '/api/x', method: 'GET' }, res, () => resolve({ passed: true }));
});

const activeUser = (sessionsValidAfter = null) => ({
    _id: userId, role: 'super_admin', isActive: true, school: null, sessionsValidAfter
});

test('a refresh token is never accepted as an access token', async (t) => {
    const original = User.findById;
    t.after(() => { User.findById = original; });
    const refresh = jwt.sign({ id: String(userId), type: 'refresh' }, process.env.JWT_SECRET);

    const result = await runProtect(refresh, activeUser());

    assert.equal(result.passed, false);
    assert.equal(result.status, 401);
});

test('an access token issued before the user signed out stops working', async (t) => {
    const original = User.findById;
    t.after(() => { User.findById = original; });
    const issuedAt = Math.floor(Date.now() / 1000) - 120;
    const token = jwt.sign({ id: String(userId), iat: issuedAt }, process.env.JWT_SECRET);

    const result = await runProtect(token, activeUser(new Date(Date.now() - 60 * 1000)));

    assert.equal(result.passed, false);
    assert.equal(result.status, 401);
});

test('a token issued after the last sign-out still works', async (t) => {
    const original = User.findById;
    t.after(() => { User.findById = original; });
    const token = jwt.sign({ id: String(userId) }, process.env.JWT_SECRET);

    const result = await runProtect(token, activeUser(new Date(Date.now() - 60 * 1000)));

    assert.equal(result.passed, true);
});

test('the token rules read the payload the way the server signs it', () => {
    assert.equal(isRefreshTokenPayload({ id: 'x', type: 'refresh' }), true);
    assert.equal(isRefreshTokenPayload({ id: 'x' }), false);
    const now = Date.now();
    assert.equal(isIssuedBeforeSessionsEnded({ iat: Math.floor(now / 1000) }, { sessionsValidAfter: new Date(now) }), false);
    assert.equal(isIssuedBeforeSessionsEnded({ iat: Math.floor(now / 1000) - 5 }, { sessionsValidAfter: new Date(now) }), true);
    assert.equal(isIssuedBeforeSessionsEnded({ iat: 1 }, { sessionsValidAfter: null }), false);
});
