import assert from 'node:assert/strict';
import test from 'node:test';
import process from 'node:process';
import { google } from 'googleapis';
import Assignment from '../models/Assignment.js';
import googleFormsOAuthService from '../services/googleFormsOAuthService.js';
import { syncGoogleFormResponses } from '../controllers/googleFormsController.js';
import errorHandler from '../middleware/errorHandler.js';

const enableForms = (t) => {
    const saved = [process.env.GOOGLE_FORMS_ENABLED, process.env.GOOGLE_FORMS_SCHOOL_IDS];
    process.env.GOOGLE_FORMS_ENABLED = 'true';
    delete process.env.GOOGLE_FORMS_SCHOOL_IDS;
    t.after(() => ['GOOGLE_FORMS_ENABLED', 'GOOGLE_FORMS_SCHOOL_IDS'].forEach((key, index) => {
        if (saved[index] === undefined) delete process.env[key];
        else process.env[key] = saved[index];
    }));
};

const sync = async (t, { ownerUserId = 'user-1', clientError = null, googleError = null }) => {
    enableForms(t);
    t.mock.method(Assignment, 'findOne', async () => ({
        _id: 'assignment-1',
        metadata: { googleForm: { formId: 'form-1', ownerUserId, questions: [] } }
    }));
    t.mock.method(googleFormsOAuthService, 'getAuthorizedClient', async () => {
        if (clientError) throw clientError;
        return { auth: {} };
    });
    t.mock.method(google, 'forms', () => ({ forms: { get: async () => { throw googleError; } } }));

    return new Promise((resolve) => {
        const res = {
            headersSent: false,
            setHeader: () => {},
            status(code) { this.statusCode = code; return this; },
            json(body) { resolve({ status: this.statusCode || 200, body }); return this; }
        };
        const req = { params: { id: 'assignment-1' }, headers: {}, schoolId: 'school-1', user: { _id: 'user-1', role: 'admin' } };
        syncGoogleFormResponses(req, res, (error) => errorHandler(error, req, res, () => {}));
    });
};
const coded = (code) => Object.assign(new Error('Connect your Google account first.'), { code });
const fromGoogle = (status) => Object.assign(new Error('Google said no'), { status, response: { status } });

for (const code of ['NOT_CONNECTED', 'MISSING_SCOPES', 'AUTH_REVOKED', 'AUTH_REFRESH_FAILED']) {
    test(`sync asks the teacher to connect Google on ${code}`, async (t) => {
        const { status, body } = await sync(t, { clientError: coded(code) });
        assert.equal(status, 409);
        assert.equal(body.code, code);
        assert.equal(body.data.connectAccount, 'self');
        assert.equal(body.message, 'Connect your Google account first.');
    });
}

test('when a colleague made the form, sync says their account needs connecting', async (t) => {
    const { status, body } = await sync(t, { ownerUserId: 'user-2', clientError: coded('NOT_CONNECTED') });
    assert.equal(status, 409);
    assert.equal(body.data.connectAccount, 'owner');
    assert.match(body.message, /teacher who created this form/);
});

test('a connected account that cannot open the form is explained, not reported as a crash', async (t) => {
    for (const googleStatus of [403, 404]) {
        const { status, body } = await sync(t, { googleError: fromGoogle(googleStatus) });
        assert.equal(status, 409);
        assert.equal(body.code, 'FORM_NOT_ACCESSIBLE');
    }
    const expired = await sync(t, { googleError: fromGoogle(401) });
    assert.equal(expired.body.code, 'AUTH_REVOKED');
});

test('an unexpected Google failure is still a server error', async (t) => {
    const { status } = await sync(t, { googleError: fromGoogle(500) });
    assert.equal(status, 500);
});
