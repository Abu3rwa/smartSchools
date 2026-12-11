import test from 'node:test';
import assert from 'node:assert/strict';

import { ReportDraft } from '../models/ReportDraft.js';
import { renderDraftPrintHtml } from '../services/reportDraftPrintService.js';
import { printReportDraft } from '../controllers/advancedReportingController.js';

const SCHOOL_A = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const SCHOOL_B = 'bbbbbbbbbbbbbbbbbbbbbbbb';
const TEACHER_1 = 'cccccccccccccccccccccccc';
const TEACHER_2 = 'dddddddddddddddddddddddd';
const STUDENT_1 = 'eeeeeeeeeeeeeeeeeeeeeeee';
const DRAFT_1 = '111111111111111111111111';

const SNAPSHOT_HTML =
    '<!DOCTYPE html><html lang="en" dir="ltr"><head><title>Progress Report</title></head>' +
    '<body><p>Frozen approved body</p><p>KPI strip and note</p></body></html>';

const chain = (value) => {
    const q = {
        select: () => q,
        sort: () => q,
        limit: () => q,
        skip: () => q,
        populate: () => q,
        setOptions: () => q,
        lean: async () => value,
        then: (resolve, reject) => Promise.resolve(value).then(resolve, reject)
    };
    return q;
};

const makeRes = () => ({
    statusCode: 200,
    body: null,
    headers: {},
    set(name, value) { this.headers[name.toLowerCase()] = value; return this; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
    send(body) { this.body = body; return this; }
});

const invoke = async (handler, req, res) => {
    handler(req, res, (err) => { res.error = err; });
    await new Promise((resolve) => setImmediate(resolve));
};

const teacherUser = (id = TEACHER_1, school = SCHOOL_A) => ({
    _id: id,
    role: 'teacher',
    roles: ['teacher'],
    school: { _id: school },
    firstName: 'Test',
    lastName: 'Teacher'
});

const adminUser = () => ({
    _id: TEACHER_2,
    role: 'admin',
    roles: ['admin'],
    school: { _id: SCHOOL_A },
    firstName: 'Test',
    lastName: 'Admin'
});

const draftDoc = (overrides = {}) => ({
    _id: DRAFT_1,
    school: SCHOOL_A,
    teacher: TEACHER_1,
    student: STUDENT_1,
    status: 'approved',
    revision: 3,
    // Deliberately different from the snapshot: printing must not re-render.
    content: '<p>Current unapproved body</p>',
    teacherRemark: 'Changed after approval',
    approvedSnapshot: { html: SNAPSHOT_HTML, revision: 3 },
    ...overrides
});

/* ------------------------------------------------------------------ */
/* R17 — the sheet is the frozen snapshot with A4 print styles          */
/* ------------------------------------------------------------------ */

test('the print styles are inserted before the document head', () => {
    const html = renderDraftPrintHtml({ html: SNAPSHOT_HTML });
    assert.match(html, /@page \{ size: A4;/);
    assert.match(html, /@media print/);
    assert.match(html, /<\/style><\/head>/);
    assert.ok(html.includes('Frozen approved body'));
});

test('a snapshot without a head still gets the print styles', () => {
    const html = renderDraftPrintHtml({ html: '<p>Bare</p>' });
    assert.ok(html.startsWith('<style>'));
    assert.ok(html.endsWith('<p>Bare</p>'));
});

test('an empty snapshot renders nothing', () => {
    assert.equal(renderDraftPrintHtml(null), '');
    assert.equal(renderDraftPrintHtml({ html: '   ' }), '');
});

/* ------------------------------------------------------------------ */
/* R17 — route guard                                                   */
/* ------------------------------------------------------------------ */

test('the print route exists and denies report_viewer', async () => {
    const { default: router } = await import('../routes/advancedReportRoutes.js');
    const layer = router.stack.find(
        (l) => l.route?.path === '/drafts/:id/print' && l.route.methods.get
    );
    assert.ok(layer, 'print route exists');

    const guards = layer.route.stack.slice(0, -1).map((s) => s.handle);
    const req = {
        user: { role: 'report_viewer', roles: ['report_viewer'], school: SCHOOL_A },
        schoolId: SCHOOL_A
    };
    const res = makeRes();
    for (const guard of guards) {
        let next = false;
        guard(req, res, () => { next = true; });
        if (!next) break;
    }
    assert.equal(res.statusCode, 403);
});

/* ------------------------------------------------------------------ */
/* R17 — access and status rules                                       */
/* ------------------------------------------------------------------ */

test('the owner prints the frozen approved copy, not the current text', async () => {
    ReportDraft.findById = () => chain(draftDoc());

    const res = makeRes();
    await invoke(printReportDraft, { user: teacherUser(), params: { id: DRAFT_1 } }, res);

    assert.equal(res.statusCode, 200, JSON.stringify(res.body));
    assert.equal(res.headers['content-type'], 'text/html; charset=utf-8');
    assert.equal(res.headers['cache-control'], 'private, no-store');
    assert.ok(res.body.includes('Frozen approved body'));
    assert.ok(res.body.includes('@page { size: A4;'));
    assert.equal(
        res.body.includes('Current unapproved body'),
        false,
        'print must never re-render the live draft'
    );
});

test('a sent report stays printable from its snapshot', async () => {
    ReportDraft.findById = () => chain(draftDoc({ status: 'sent' }));

    const res = makeRes();
    await invoke(printReportDraft, { user: teacherUser(), params: { id: DRAFT_1 } }, res);
    assert.equal(res.statusCode, 200);
});

test('an admin can print a teacher\'s approved report', async () => {
    ReportDraft.findById = () => chain(draftDoc());

    const res = makeRes();
    await invoke(printReportDraft, { user: adminUser(), params: { id: DRAFT_1 } }, res);
    assert.equal(res.statusCode, 200);
});

test('another teacher in the same school cannot print it', async () => {
    ReportDraft.findById = () => chain(draftDoc());

    const res = makeRes();
    await invoke(
        printReportDraft,
        { user: teacherUser(TEACHER_2), params: { id: DRAFT_1 } },
        res
    );
    assert.equal(res.statusCode, 403);
});

test('a draft from another school cannot be printed', async () => {
    ReportDraft.findById = () => chain(draftDoc({ school: SCHOOL_B }));

    const res = makeRes();
    await invoke(printReportDraft, { user: teacherUser(), params: { id: DRAFT_1 } }, res);
    assert.equal(res.statusCode, 403);
});

test('a draft that was never approved is refused', async () => {
    ReportDraft.findById = () => chain(draftDoc({ status: 'draft', approvedSnapshot: null }));

    const res = makeRes();
    await invoke(printReportDraft, { user: teacherUser(), params: { id: DRAFT_1 } }, res);
    assert.equal(res.statusCode, 409);
    assert.equal(res.body.code, 'DRAFT_NOT_PRINTABLE');
});

test('an approved report with no frozen copy is refused, not re-rendered', async () => {
    ReportDraft.findById = () => chain(draftDoc({ approvedSnapshot: null }));

    const res = makeRes();
    await invoke(printReportDraft, { user: teacherUser(), params: { id: DRAFT_1 } }, res);
    assert.equal(res.statusCode, 409);
    assert.equal(res.body.code, 'SNAPSHOT_MISSING');
});

test('a missing draft answers 404', async () => {
    ReportDraft.findById = () => chain(null);

    const res = makeRes();
    await invoke(printReportDraft, { user: teacherUser(), params: { id: DRAFT_1 } }, res);
    assert.equal(res.statusCode, 404);
});
