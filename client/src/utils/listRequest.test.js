import assert from 'node:assert/strict';
import test from 'node:test';
import { isListCurrent, LIST_FRESH_MS, listOwner, startListRequest } from './listRequest.js';

const owner = listOwner({ auth: { user: { _id: 'u1', role: 'teacher' } } });
const request = startListRequest({ arg: { academicYear: '2026-2027' }, requestId: 'r1', owner });

test('a running or fresh request for the same list is reused', () => {
    const wanted = { owner, params: { academicYear: '2026-2027', search: undefined }, now: 1000 };
    assert.equal(isListCurrent(request, wanted), true);
    assert.equal(isListCurrent({ ...request, loadedAt: 1000 }, wanted), true);
    assert.equal(isListCurrent({ ...request, loadedAt: 1000 }, { ...wanted, now: 1000 + LIST_FRESH_MS }), false);
});

test('other filters, another account or another role are never reused', () => {
    assert.equal(isListCurrent(request, { owner, params: { academicYear: '2025-2026' } }), false);
    assert.equal(isListCurrent(request, { owner, params: {} }), false);
    assert.equal(isListCurrent(request, { owner: 'u1:admin', params: { academicYear: '2026-2027' } }), false);
    assert.equal(isListCurrent(null, { owner, params: {} }), false);
});
