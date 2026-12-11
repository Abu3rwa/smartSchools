// Custom request headers the browser app sends cross-origin. The CORS
// preflight rejects any header missing from this list, so a header added to a
// client call must be added here in the same change.
export const allowedRequestHeaders = [
    'Content-Type',
    'Authorization',
    'X-Session-Id',
    'x-session-id',
    'X-Academic-Year',
    'x-academic-year',
    'X-Academic-Semester',
    'x-academic-semester',
    // Report generation sends this so a retried request cannot create a
    // second draft (R14).
    'Idempotency-Key',
    'idempotency-key'
];
