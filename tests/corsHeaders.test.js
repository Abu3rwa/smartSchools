import assert from 'node:assert/strict';
import test from 'node:test';

import { allowedRequestHeaders } from '../config/corsHeaders.js';

const normalized = allowedRequestHeaders.map((header) => header.toLowerCase());

test('the idempotency header is allowed through CORS preflight', () => {
    // The report generator sends Idempotency-Key on generate (R14). This is
    // the header whose absence produced
    // "Request header field idempotency-key is not allowed" in production.
    assert.equal(normalized.includes('idempotency-key'), true);
});

test('the existing cross-origin headers are still allowed', () => {
    for (const header of ['content-type', 'authorization', 'x-session-id', 'x-academic-year', 'x-academic-semester']) {
        assert.equal(normalized.includes(header), true, header);
    }
});

test('every allowed header entry is a non-empty string', () => {
    for (const header of allowedRequestHeaders) {
        assert.equal(typeof header, 'string');
        assert.ok(header.trim().length > 0);
    }
});
