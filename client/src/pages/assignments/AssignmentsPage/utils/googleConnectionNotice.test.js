import assert from 'node:assert/strict';
import test from 'node:test';
import { googleConnectionNotice } from './googleConnectionNotice.js';

const failure = (code, connectAccount) => ({ response: { data: { code, data: { connectAccount } } } });

test('a teacher whose own account is the problem can connect it', () => {
  assert.deepEqual(googleConnectionNotice(failure('NOT_CONNECTED', 'self')), { messageKey: 'notConnected', canConnect: true });
  assert.deepEqual(googleConnectionNotice(failure('AUTH_REVOKED', 'self')), { messageKey: 'expired', canConnect: true });
  assert.deepEqual(googleConnectionNotice(failure('FORM_NOT_ACCESSIBLE', 'self')), { messageKey: 'wrongAccount', canConnect: true });
});

test("a colleague's account gets an explanation without a connect button", () => {
  assert.deepEqual(googleConnectionNotice(failure('NOT_CONNECTED', 'owner')), { messageKey: 'owner', canConnect: false });
});

test('other failures keep their normal error message', () => {
  assert.equal(googleConnectionNotice(failure('EMAIL_VERIFICATION_REQUIRED')), null);
  assert.equal(googleConnectionNotice(new Error('offline')), null);
});
