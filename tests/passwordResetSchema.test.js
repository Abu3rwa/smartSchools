import test from 'node:test';
import assert from 'node:assert/strict';

import { resetPasswordBodySchema } from '../schemas/authSchemas.js';

test('the reset request keeps the token the email link carries', () => {
    const parsed = resetPasswordBodySchema.parse({ token: 'a'.repeat(64), password: 'NewPassword1' });
    assert.equal(parsed.token, 'a'.repeat(64));
    assert.equal(parsed.password, 'NewPassword1');
});

test('a reset request without a token is refused by the schema', () => {
    assert.equal(resetPasswordBodySchema.safeParse({ password: 'NewPassword1' }).success, false);
});
