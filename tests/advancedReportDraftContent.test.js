import test from 'node:test';
import assert from 'node:assert/strict';

import { ReportDraft } from '../models/ReportDraft.js';
import { sanitizeDraftContent } from '../services/reportDraftContent.js';
import { updateReportDraft } from '../controllers/advancedReportingController.js';

const SCHOOL_A = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const SCHOOL_B = 'bbbbbbbbbbbbbbbbbbbbbbbb';
const TEACHER_1 = 'cccccccccccccccccccccccc';
const TEACHER_2 = 'dddddddddddddddddddddddd';
const STUDENT_1 = 'eeeeeeeeeeeeeeeeeeeeeeee';
const DRAFT_1 = '111111111111111111111111';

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
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; }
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

const draftDoc = (overrides = {}) => ({
    _id: DRAFT_1,
    school: SCHOOL_A,
    teacher: TEACHER_1,
    student: STUDENT_1,
    status: 'draft',
    revision: 2,
    content: '<p>Original</p>',
    recipients: { student: true, mother: true, father: true, guardian: true, teacher: false },
    teacherRemark: '',
    ...overrides
});

/* ------------------------------------------------------------------ */
/* R19 — the stored draft only ever holds the editor's eight formats   */
/* ------------------------------------------------------------------ */

test('the allowed formats survive sanitizing', () => {
    const html =
        '<h2>Heading</h2><h3>Sub</h3><p>Some <strong>bold</strong> and <em>italic</em> text.</p>' +
        '<ul><li>One</li><li>Two</li></ul><ol><li>Three</li></ol>';
    assert.equal(sanitizeDraftContent(html), html);
});

test('tags the editor cannot produce are removed but their text is kept', () => {
    assert.equal(
        sanitizeDraftContent('<p>Some <b>bold</b> and <span>wrapped</span> text</p>'),
        '<p>Some bold and wrapped text</p>'
    );
});

test('pasted blocks and line breaks do not fuse neighbouring words', () => {
    assert.equal(sanitizeDraftContent('<div>First</div><div>Second</div>'), '<p>First</p><p>Second</p>');
    assert.equal(sanitizeDraftContent('One<br>Two'), '<p>One</p><p>Two</p>');
});

test('scripts and styles are removed with their content', () => {
    assert.equal(
        sanitizeDraftContent('<p>Safe</p><script>alert(1)</script><style>p{color:red}</style>'),
        '<p>Safe</p>'
    );
    assert.equal(sanitizeDraftContent('<script>alert(1)</script>'), '');
});

test('event handlers, style attributes and unsafe links are stripped', () => {
    assert.equal(
        sanitizeDraftContent('<p onclick="steal()" style="color:red">Text</p>'),
        '<p>Text</p>'
    );
    assert.equal(
        sanitizeDraftContent('<p>See <a href="javascript:steal()">this</a></p>'),
        '<p>See this</p>'
    );
    assert.equal(
        sanitizeDraftContent('<img src=x onerror="steal()">'),
        ''
    );
});

/* ------------------------------------------------------------------ */
/* R19 — the PATCH endpoint enforces the same boundary                 */
/* ------------------------------------------------------------------ */

test('a non-text content value is refused before any query', async () => {
    let queried = false;
    ReportDraft.findById = () => {
        queried = true;
        return chain(draftDoc());
    };

    const res = makeRes();
    await invoke(updateReportDraft, {
        user: teacherUser(),
        params: { id: DRAFT_1 },
        body: { content: { html: '<p>x</p>' } }
    }, res);

    assert.equal(res.statusCode, 400);
    assert.equal(res.body.code, 'INVALID_CONTENT');
    assert.equal(queried, false);
});

test('content that sanitizes to nothing is refused, not saved empty', async () => {
    ReportDraft.findById = () => chain(draftDoc());
    let updated = false;
    ReportDraft.findOneAndUpdate = async () => {
        updated = true;
        return draftDoc();
    };

    const res = makeRes();
    await invoke(updateReportDraft, {
        user: teacherUser(),
        params: { id: DRAFT_1 },
        body: { content: '<script>alert(1)</script>' }
    }, res);

    assert.equal(res.statusCode, 400);
    assert.equal(res.body.code, 'EMPTY_CONTENT');
    assert.equal(updated, false, 'nothing may be written for empty content');
});

test('teacher edits are stored sanitized', async () => {
    ReportDraft.findById = () => chain(draftDoc());
    let captured = null;
    ReportDraft.findOneAndUpdate = async (filter, update) => {
        captured = { filter, update };
        return draftDoc({ content: update.$set.content });
    };

    const res = makeRes();
    await invoke(updateReportDraft, {
        user: teacherUser(),
        params: { id: DRAFT_1 },
        body: {
            content: '<p onmouseover="steal()">Good <strong>work</strong>.</p><script>alert(1)</script>'
        }
    }, res);

    assert.equal(res.statusCode, 200, JSON.stringify(res.body));
    assert.equal(captured.update.$set.content, '<p>Good <strong>work</strong>.</p>');
    assert.doesNotMatch(JSON.stringify(captured), /onmouseover|script/);
    assert.equal(captured.update.$inc.revision, 1);
});

test('an edit without content leaves the stored text untouched', async () => {
    ReportDraft.findById = () => chain(draftDoc());
    let captured = null;
    ReportDraft.findOneAndUpdate = async (filter, update) => {
        captured = update;
        return draftDoc();
    };

    const res = makeRes();
    await invoke(updateReportDraft, {
        user: teacherUser(),
        params: { id: DRAFT_1 },
        body: { teacherRemark: 'Keep going!' }
    }, res);

    assert.equal(res.statusCode, 200, JSON.stringify(res.body));
    assert.equal('content' in captured.$set, false);
    assert.equal(captured.$set.teacherRemark, 'Keep going!');
});

test('another teacher still cannot edit this draft', async () => {
    ReportDraft.findById = () => chain(draftDoc());
    let updated = false;
    ReportDraft.findOneAndUpdate = async () => {
        updated = true;
        return draftDoc();
    };

    const res = makeRes();
    await invoke(updateReportDraft, {
        user: teacherUser(TEACHER_2),
        params: { id: DRAFT_1 },
        body: { content: '<p>Mine now</p>' }
    }, res);

    assert.equal(res.statusCode, 403);
    assert.equal(updated, false);
});

test('a draft from another school still cannot be edited', async () => {
    ReportDraft.findById = () => chain(draftDoc({ school: SCHOOL_B }));

    const res = makeRes();
    await invoke(updateReportDraft, {
        user: teacherUser(TEACHER_1, SCHOOL_A),
        params: { id: DRAFT_1 },
        body: { content: '<p>Cross school</p>' }
    }, res);

    assert.equal(res.statusCode, 403);
});
