import test from 'node:test';
import assert from 'node:assert/strict';

import Student from '../models/Student.js';
import Teacher from '../models/Teacher.js';
import Class from '../models/Class.js';
import TeacherPeriodAssignment from '../models/TeacherPeriodAssignment.js';
import { ReportProfile } from '../models/ReportProfile.js';
import { ReportDraft } from '../models/ReportDraft.js';
import gradeService from '../services/gradeService.js';
import aiService from '../services/aiservice.js';
import emailService from '../services/emailService.js';
import {
    cancelReportDraft,
    generateAdvancedReport,
    getReportDraft,
    getReportDrafts,
    sendReportDraft
} from '../controllers/advancedReportingController.js';

const SCHOOL_A = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const SCHOOL_B = 'bbbbbbbbbbbbbbbbbbbbbbbb';
const TEACHER_1 = 'cccccccccccccccccccccccc';
const TEACHER_2 = 'dddddddddddddddddddddddd';
const STUDENT_1 = 'eeeeeeeeeeeeeeeeeeeeeeee';
const CLASS_1 = 'ffffffffffffffffffffffff';
const DRAFT_1 = '111111111111111111111111';
const DRAFT_2 = '222222222222222222222222';
const DRAFT_3 = '333333333333333333333333';
const TEN_MINUTES = 10 * 60 * 1000;

const chain = (value) => {
    const q = {
        select: () => q,
        sort: () => q,
        limit: () => q,
        skip: () => q,
        populate: () => q,
        setOptions: () => q,
        lean: async () => value,
        distinct: async () => value,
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

const studentDoc = () => ({
    _id: STUDENT_1,
    firstName: 'Test',
    lastName: 'Student',
    school: { _id: SCHOOL_A, name: 'School A' },
    currentClass: { _id: CLASS_1, name: 'Grade 5' },
    enrolledClasses: [CLASS_1],
    user: { email: 'student@family.test' }
});

const draftDoc = (overrides = {}) => {
    const doc = {
        _id: DRAFT_1,
        school: SCHOOL_A,
        teacher: { _id: TEACHER_1, firstName: 'Test', lastName: 'Teacher', email: 'teacher@school.test' },
        student: studentDoc(),
        status: 'draft',
        content: '<p>Report body</p>',
        language: 'english',
        requestedLanguages: ['en'],
        period: 'November 2026',
        dateRange: { startDate: new Date('2026-11-01'), endDate: new Date('2026-11-30') },
        recipients: { student: true, mother: true, father: true, guardian: true, teacher: false },
        teacherRemark: '',
        evidenceSnapshot: null,
        revision: 0,
        approvedSnapshot: null,
        ...overrides
    };
    doc.save = async function save() {
        doc.saved = true;
        return doc;
    };
    return doc;
};

/* ------------------------------------------------------------------ */
/* R13 — cancel state machine                                          */
/* ------------------------------------------------------------------ */

test('cancel allows a draft and an approved draft', async () => {
    for (const status of ['draft', 'approved']) {
        const doc = draftDoc({ status });
        ReportDraft.findById = () => chain(doc);
        const res = makeRes();
        await invoke(cancelReportDraft, {
            user: teacherUser(),
            params: { id: DRAFT_1 },
            schoolId: SCHOOL_A
        }, res);
        assert.equal(res.statusCode, 200, status);
        assert.equal(doc.status, 'cancelled');
    }
});

test('cancel refuses a partially delivered report with a delivery-status reason', async () => {
    const doc = draftDoc({ status: 'partial' });
    ReportDraft.findById = () => chain(doc);
    const res = makeRes();
    await invoke(cancelReportDraft, {
        user: teacherUser(),
        params: { id: DRAFT_1 },
        schoolId: SCHOOL_A
    }, res);
    assert.equal(res.statusCode, 409);
    assert.equal(res.body.code, 'CHECK_DELIVERY_STATUS');
    assert.match(res.body.message, /delivery status/i);
    assert.equal(doc.status, 'partial');
    assert.equal(doc.saved, undefined);
});

test('cancel refuses an unconfirmed delivery', async () => {
    ReportDraft.findById = () => chain(draftDoc({ status: 'unknown' }));
    const res = makeRes();
    await invoke(cancelReportDraft, {
        user: teacherUser(),
        params: { id: DRAFT_1 },
        schoolId: SCHOOL_A
    }, res);
    assert.equal(res.statusCode, 409);
    assert.equal(res.body.code, 'CHECK_DELIVERY_STATUS');
});

test('cancel refuses an active send but not a stale one', async () => {
    const active = draftDoc({ status: 'sending', sendingStartedAt: new Date(Date.now() - 60 * 1000) });
    ReportDraft.findById = () => chain(active);
    let res = makeRes();
    await invoke(cancelReportDraft, {
        user: teacherUser(),
        params: { id: DRAFT_1 },
        schoolId: SCHOOL_A
    }, res);
    assert.equal(res.statusCode, 409);
    assert.equal(res.body.code, 'SEND_IN_PROGRESS');

    // Eleven minutes of "sending" means the process that claimed it is gone.
    const stale = draftDoc({
        status: 'sending',
        sendingStartedAt: new Date(Date.now() - TEN_MINUTES - 60 * 1000)
    });
    ReportDraft.findById = () => chain(stale);
    res = makeRes();
    await invoke(cancelReportDraft, {
        user: teacherUser(),
        params: { id: DRAFT_1 },
        schoolId: SCHOOL_A
    }, res);
    assert.equal(res.statusCode, 409);
    assert.equal(res.body.code, 'CHECK_DELIVERY_STATUS');
    assert.equal(stale.status, 'unknown');
});

/* ------------------------------------------------------------------ */
/* R12 — sending lease                                                 */
/* ------------------------------------------------------------------ */

test('a stale sending draft is read as unknown, never sent', async () => {
    const stale = draftDoc({
        status: 'sending',
        sendingStartedAt: new Date(Date.now() - TEN_MINUTES - 60 * 1000)
    });
    ReportDraft.findById = () => chain(stale);
    const res = makeRes();
    await invoke(getReportDraft, {
        user: teacherUser(),
        params: { id: DRAFT_1 },
        schoolId: SCHOOL_A
    }, res);

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.data.status, 'unknown');
    assert.match(res.body.data.sendError, /check the delivery status/i);
});

test('a recent sending draft stays sending', async () => {
    const active = draftDoc({ status: 'sending', sendingStartedAt: new Date(Date.now() - 60 * 1000) });
    ReportDraft.findById = () => chain(active);
    const res = makeRes();
    await invoke(getReportDraft, {
        user: teacherUser(),
        params: { id: DRAFT_1 },
        schoolId: SCHOOL_A
    }, res);
    assert.equal(res.body.data.status, 'sending');
});

test('a retry after a stale send does not re-send anything', async () => {
    const stale = draftDoc({
        status: 'sending',
        sendingStartedAt: new Date(Date.now() - TEN_MINUTES - 60 * 1000)
    });
    ReportDraft.findById = () => chain(stale);
    let sends = 0;
    emailService.sendReportEmails = async () => {
        sends += 1;
        return { success: true, sent: 1, failed: 0, unknown: 0, results: [] };
    };
    const res = makeRes();
    await invoke(sendReportDraft, {
        user: teacherUser(),
        params: { id: DRAFT_1 },
        schoolId: SCHOOL_A
    }, res);
    assert.equal(res.statusCode, 400);
    assert.equal(res.body.code, 'CHECK_DELIVERY_STATUS');
    assert.equal(sends, 0, 'an unconfirmed send is never repeated automatically');
    assert.equal(stale.status, 'unknown');
});

test('the drafts list expires stale sends in its own scope', async () => {
    let captured = null;
    ReportDraft.updateMany = async (query) => {
        captured = query;
        return { modifiedCount: 0 };
    };
    ReportDraft.find = () => chain([]);
    ReportDraft.countDocuments = async () => 0;

    const res = makeRes();
    await invoke(getReportDrafts, {
        user: teacherUser(),
        schoolId: SCHOOL_A,
        query: {}
    }, res);

    assert.equal(res.statusCode, 200);
    assert.ok(captured, 'stale sends are swept before the list is read');
    assert.equal(captured.status, 'sending');
    assert.ok(String(captured.teacher) === TEACHER_1, 'a teacher only touches their own drafts');
});

/* ------------------------------------------------------------------ */
/* R11 — regenerate supersedes the old draft                           */
/* ------------------------------------------------------------------ */

const mockBaseline = () => {
    Student.findById = () => chain(studentDoc());
    Student.findOne = () => chain({ currentClass: CLASS_1, enrolledClasses: [CLASS_1] });
    Teacher.findOne = () => chain({ _id: '999999999999999999999999', user: TEACHER_1 });
    Teacher.findById = () => chain({ user: TEACHER_1, assignedClasses: [] });
    Class.find = () => chain([CLASS_1]);
    TeacherPeriodAssignment.find = () => chain([]);
    ReportProfile.resolveEffective = async () => null;
    gradeService.getStudentGradesByDateRange = async () => [
        { marks: 8, maxMarks: 10, subject: { name: 'Math' }, gradeType: 'quiz', date: new Date('2026-11-05') }
    ];
    aiService.generateAdvancedReport = async () => ({
        text: '<p>Generated</p>',
        language: 'english',
        requestedLanguages: ['en'],
        tokenUsage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 }
    });
};

const generateReq = (body = {}) => ({
    user: teacherUser(),
    schoolId: SCHOOL_A,
    body: {
        studentId: STUDENT_1,
        reportType: 'monthly',
        sources: ['grades'],
        ...body
    }
});

test('regenerating cancels the previous draft and points it at the new one', async () => {
    mockBaseline();
    const previous = draftDoc({ _id: DRAFT_3, status: 'approved' });
    ReportDraft.findById = () => chain(previous);
    let created = null;
    ReportDraft.create = async (doc) => {
        created = doc;
        return { _id: DRAFT_2, status: 'draft', createdAt: new Date(), ...doc };
    };
    let cancelled = null;
    ReportDraft.updateOne = async (filter, update) => {
        cancelled = { filter, update };
        return { modifiedCount: 1 };
    };

    const res = makeRes();
    await invoke(generateAdvancedReport, generateReq({ regenerateFrom: DRAFT_3 }), res);

    assert.equal(res.statusCode, 200, JSON.stringify(res.body));
    assert.ok(created, 'the new draft is created first');
    assert.equal(cancelled.filter._id, DRAFT_3);
    assert.deepEqual(cancelled.filter.status.$in, ['draft', 'approved', 'failed']);
    assert.equal(cancelled.update.$set.status, 'cancelled');
    assert.equal(String(cancelled.update.$set.supersededBy), DRAFT_2);
    assert.equal(String(res.body.data.supersededDraftId), DRAFT_3);
});

test('regenerating refuses to cancel a delivered report and does no AI work', async () => {
    mockBaseline();
    let aiCalls = 0;
    aiService.generateAdvancedReport = async () => {
        aiCalls += 1;
        return { text: '<p>Generated</p>', language: 'english', requestedLanguages: ['en'], tokenUsage: {} };
    };
    ReportDraft.findById = () => chain(draftDoc({ _id: DRAFT_3, status: 'partial' }));

    const res = makeRes();
    await invoke(generateAdvancedReport, generateReq({ regenerateFrom: DRAFT_3 }), res);

    assert.equal(res.statusCode, 409);
    assert.equal(res.body.code, 'DRAFT_NOT_SUPERSEDABLE');
    assert.equal(aiCalls, 0, 'a refused regenerate must not spend AI credits');
});

test('a previous draft in another school cannot be superseded', async () => {
    mockBaseline();
    ReportDraft.findById = () => chain(draftDoc({ _id: DRAFT_3, status: 'draft', school: SCHOOL_B }));

    const res = makeRes();
    await invoke(generateAdvancedReport, generateReq({ regenerateFrom: DRAFT_3 }), res);
    assert.equal(res.statusCode, 403);
});

/* ------------------------------------------------------------------ */
/* R14 — idempotent generation                                         */
/* ------------------------------------------------------------------ */

const replayReq = (key) => {
    const req = generateReq();
    req.get = (name) => (name.toLowerCase() === 'idempotency-key' ? key : undefined);
    return req;
};

test('a replayed key returns the existing draft without calling the AI again', async () => {
    mockBaseline();
    const existing = draftDoc({
        _id: DRAFT_2,
        status: 'draft',
        content: '<p>Already generated</p>',
        student: STUDENT_1,
        tokenUsage: { inputTokens: 2, outputTokens: 3, totalTokens: 5 },
        evidenceSnapshot: { availableSources: ['grades'], noDataSources: [], failedSources: [], totalRecordCount: 1, sources: {} }
    });
    ReportDraft.findOne = () => chain(existing);
    let aiCalls = 0;
    aiService.generateAdvancedReport = async () => {
        aiCalls += 1;
        return { text: '<p>New</p>', language: 'english', requestedLanguages: ['en'], tokenUsage: {} };
    };

    const res = makeRes();
    await invoke(generateAdvancedReport, replayReq('attempt-1'), res);

    assert.equal(res.statusCode, 200);
    assert.equal(aiCalls, 0);
    assert.equal(String(res.body.data.draft._id), DRAFT_2);
    assert.equal(res.body.data.report, '<p>Already generated</p>');
    assert.equal(res.body.data.replay, true);
});

test('the idempotency key is stored on the new draft', async () => {
    mockBaseline();
    ReportDraft.findOne = () => chain(null);
    let created = null;
    ReportDraft.create = async (doc) => {
        created = doc;
        return { _id: DRAFT_2, status: 'draft', createdAt: new Date(), ...doc };
    };

    const res = makeRes();
    await invoke(generateAdvancedReport, replayReq('attempt-2'), res);

    assert.equal(res.statusCode, 200, JSON.stringify(res.body));
    assert.equal(created.idempotencyKey, 'attempt-2');
});

test('a duplicate insert for the same key returns the first draft', async () => {
    mockBaseline();
    const existing = draftDoc({ _id: DRAFT_2, content: '<p>First</p>', student: STUDENT_1 });
    let lookups = 0;
    ReportDraft.findOne = () => {
        lookups += 1;
        return chain(lookups === 1 ? null : existing);
    };
    ReportDraft.create = async () => {
        const error = new Error('E11000 duplicate key');
        error.code = 11000;
        throw error;
    };

    const res = makeRes();
    await invoke(generateAdvancedReport, replayReq('attempt-3'), res);

    assert.equal(res.statusCode, 200);
    assert.equal(String(res.body.data.draft._id), DRAFT_2);
});

test('a non-string idempotency key is refused before any query', async () => {
    const res = makeRes();
    const req = generateReq();
    req.get = (name) => (name.toLowerCase() === 'idempotency-key' ? { $ne: null } : undefined);
    await invoke(generateAdvancedReport, req, res);
    assert.equal(res.statusCode, 400);
    assert.equal(res.body.code, 'INVALID_IDEMPOTENCY_KEY');
});
