import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';

import Student from '../models/Student.js';
import School from '../models/School.js';
import Teacher from '../models/Teacher.js';
import Class from '../models/Class.js';
import TeacherPeriodAssignment from '../models/TeacherPeriodAssignment.js';
import { ReportProfile } from '../models/ReportProfile.js';
import { ReportDraft } from '../models/ReportDraft.js';
import { ReportTemplate } from '../models/ReportTemplate.js';
import { AITokenUsage } from '../models/AITokenUsage.js';
import gradeService from '../services/gradeService.js';
import aiService from '../services/aiservice.js';
import emailService from '../services/emailService.js';
import {
    generateAdvancedReport,
    getDraftEmailPreview,
    getEmailStatus,
    getReportDrafts,
    getReportHistory,
    updateReportTemplate,
    deleteReportTemplate
} from '../controllers/advancedReportingController.js';

const SCHOOL_A = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const SCHOOL_B = 'bbbbbbbbbbbbbbbbbbbbbbbb';
const TEACHER_1 = 'cccccccccccccccccccccccc';
const TEACHER_2 = 'dddddddddddddddddddddddd';
const STUDENT_1 = 'eeeeeeeeeeeeeeeeeeeeeeee';
const CLASS_1 = 'ffffffffffffffffffffffff';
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
        distinct: async () => value,
        then: (resolve, reject) => Promise.resolve(value).then(resolve, reject)
    };
    return q;
};

const makeRes = () => {
    const res = {
        statusCode: 200,
        body: null,
        status(code) { this.statusCode = code; return this; },
        json(body) { this.body = body; return this; }
    };
    return res;
};


// asyncHandler does not return the handler promise; let its microtasks finish.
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
    parentInfo: { motherEmail: 'mother@family.test', motherName: 'Mom' },
    user: { email: 'student@family.test' }
});

const draftDoc = (overrides = {}) => ({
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
    save: async function () { return this; },
    ...overrides
});

/* ------------------------------------------------------------------ */
/* Route guards                                                        */
/* ------------------------------------------------------------------ */

test('generation route denies the read-only report_viewer role', async () => {
    const { default: router } = await import('../routes/advancedReportRoutes.js');
    const layer = router.stack.find((l) => l.route?.path === '/generate-advanced' && l.route.methods.post);
    assert.ok(layer, 'generate-advanced route exists');
    // Run every guard before the controller handler.
    const guards = layer.route.stack.slice(0, -1).map((s) => s.handle);
    const req = { user: { role: 'report_viewer', roles: ['report_viewer'], school: SCHOOL_A }, schoolId: SCHOOL_A };
    const res = makeRes();
    let reachedController = false;
    for (const guard of guards) {
        let next = false;
        guard(req, res, () => { next = true; });
        if (!next) break;
    }
    reachedController = res.statusCode === 200;
    assert.equal(reachedController, false, 'report_viewer must not reach generation');
    assert.equal(res.statusCode, 403);
});

/* ------------------------------------------------------------------ */
/* Draft preview / status ownership                                    */
/* ------------------------------------------------------------------ */

test('email preview is restricted to the draft owner (or admin), not the whole school', async () => {
    ReportDraft.findById = () => chain(draftDoc());
    const req = { user: teacherUser(TEACHER_2), params: { id: DRAFT_1 }, schoolId: SCHOOL_A };
    const res = makeRes();
    await invoke(getDraftEmailPreview, req, res);
    assert.equal(res.statusCode, 403);
});

test('email preview cross-school access stays denied', async () => {
    ReportDraft.findById = () => chain(draftDoc({ school: SCHOOL_B }));
    const req = { user: teacherUser(TEACHER_1, SCHOOL_A), params: { id: DRAFT_1 }, schoolId: SCHOOL_A };
    const res = makeRes();
    await invoke(getDraftEmailPreview, req, res);
    assert.equal(res.statusCode, 403);
});

test('email preview owner can read the preview', async () => {
    ReportDraft.findById = () => chain(draftDoc());
    const req = { user: teacherUser(TEACHER_1), params: { id: DRAFT_1 }, schoolId: SCHOOL_A };
    const res = makeRes();
    await invoke(getDraftEmailPreview, req, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.success, true);
    assert.ok(res.body.data.html.includes('Report body'));
});

test('email status is restricted to the draft owner for teachers', async () => {
    ReportDraft.findById = () => chain(draftDoc());
    emailService.getEmailStatus = async () => ({ total: 0, sent: 0, failed: 0, pending: 0, details: [] });
    const req = { user: teacherUser(TEACHER_2), params: { reportId: DRAFT_1 }, schoolId: SCHOOL_A };
    const res = makeRes();
    await invoke(getEmailStatus, req, res);
    assert.equal(res.statusCode, 403);
});

test('history query scopes teachers to their own reports', async () => {
    let capturedQuery = null;
    AITokenUsage.find = (query) => { capturedQuery = query; return chain([]); };
    AITokenUsage.countDocuments = async () => 0;
    const req = { user: teacherUser(TEACHER_1), query: {}, schoolId: SCHOOL_A };
    const res = makeRes();
    await invoke(getReportHistory, req, res);
    assert.equal(res.statusCode, 200);
    assert.equal(String(capturedQuery.user), TEACHER_1, 'teacher history must filter by the requesting user');
});

/* ------------------------------------------------------------------ */
/* Generation: teacher must actually have access to the student        */
/* ------------------------------------------------------------------ */

test('generation denies a teacher with no assignment to the student', async () => {
    Student.findById = () => chain(studentDoc());
    // No Teacher profile => no class assignments => no access.
    Teacher.findOne = () => chain(null);
    ReportProfile.resolveEffective = async () => null;
    gradeService.getStudentGradesByDateRange = async () => [];

    const req = {
        user: teacherUser(TEACHER_1),
        schoolId: SCHOOL_A,
        body: { studentId: STUDENT_1, reportType: 'monthly', sources: ['grades'] }
    };
    const res = makeRes();
    await invoke(generateAdvancedReport, req, res);
    assert.equal(res.statusCode, 403);
});

test('generation still works for a teacher assigned to the student class', async () => {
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
    let created = null;
    ReportDraft.create = async (doc) => {
        created = doc;
        return { _id: DRAFT_1, status: 'draft', createdAt: new Date(), ...doc };
    };

    const req = {
        user: teacherUser(TEACHER_1),
        schoolId: SCHOOL_A,
        body: { studentId: STUDENT_1, reportType: 'monthly', sources: ['grades'] }
    };
    const res = makeRes();
    await invoke(generateAdvancedReport, req, res);
    assert.equal(res.statusCode, 200, JSON.stringify(res.body));
    assert.equal(res.body.success, true);
    assert.ok(created, 'a draft is saved');
});

test('generation rejects an empty source selection instead of running every collector', async () => {
    Student.findById = () => chain(studentDoc());
    Student.findOne = () => chain({ currentClass: CLASS_1, enrolledClasses: [CLASS_1] });
    Teacher.findOne = () => chain({ _id: '999999999999999999999999', user: TEACHER_1 });
    Teacher.findById = () => chain({ user: TEACHER_1, assignedClasses: [] });
    Class.find = () => chain([CLASS_1]);
    TeacherPeriodAssignment.find = () => chain([]);
    ReportProfile.resolveEffective = async () => null;
    let evidenceCalled = false;
    gradeService.getStudentGradesByDateRange = async () => { evidenceCalled = true; return []; };

    const req = {
        user: teacherUser(TEACHER_1),
        schoolId: SCHOOL_A,
        body: { studentId: STUDENT_1, reportType: 'monthly', sources: [] }
    };
    const res = makeRes();
    await invoke(generateAdvancedReport, req, res);
    assert.equal(res.statusCode, 400);
    assert.equal(evidenceCalled, false, 'no collector may run for an empty source selection');
});

/* ------------------------------------------------------------------ */
/* F13 — admin rights follow the acting role, never roles[]            */
/* ------------------------------------------------------------------ */

test('a teacher-mode account with admin in roles[] cannot read another teacher\'s draft preview', async () => {
    ReportDraft.findById = () => chain(draftDoc());
    const req = {
        // Acting role is teacher; roles[] only says the account may switch modes.
        user: { ...teacherUser(TEACHER_2), roles: ['teacher', 'admin'] },
        params: { id: DRAFT_1 },
        schoolId: SCHOOL_A
    };
    const res = makeRes();
    await invoke(getDraftEmailPreview, req, res);
    assert.equal(res.statusCode, 403);
});

test('an acting admin can read another teacher\'s draft preview', async () => {
    ReportDraft.findById = () => chain(draftDoc());
    const req = {
        user: {
            _id: TEACHER_2,
            role: 'admin',
            roles: ['admin'],
            school: { _id: SCHOOL_A },
            firstName: 'Test',
            lastName: 'Admin'
        },
        params: { id: DRAFT_1 },
        schoolId: SCHOOL_A
    };
    const res = makeRes();
    await invoke(getDraftEmailPreview, req, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.success, true);
});

test('a teacher-mode account with admin in roles[] still lists only its own drafts', async () => {
    let capturedQuery = null;
    ReportDraft.find = (query) => { capturedQuery = query; return chain([]); };
    ReportDraft.countDocuments = async () => 0;
    // The list sweeps stale sends first; this test only checks the list scope.
    ReportDraft.updateMany = async () => ({ modifiedCount: 0 });
    const req = {
        user: { ...teacherUser(TEACHER_1), roles: ['teacher', 'admin'] },
        query: {},
        schoolId: SCHOOL_A
    };
    const res = makeRes();
    await invoke(getReportDrafts, req, res);
    assert.equal(res.statusCode, 200);
    assert.equal(String(capturedQuery.teacher), TEACHER_1, 'roles[] must not widen a teacher-mode list');
});

/* ------------------------------------------------------------------ */
/* F18 — template CRUD compares school ids, not inspect strings       */
/* ------------------------------------------------------------------ */

const TEMPLATE_1 = '222222222222222222222222';

// `protect` populates user.school, so the request carries a School document.
const populatedSchool = (id) => new School({ _id: new mongoose.Types.ObjectId(id), name: 'School A' });

const templateDoc = (schoolId = SCHOOL_A) => {
    const doc = new ReportTemplate({
        _id: new mongoose.Types.ObjectId(TEMPLATE_1),
        schoolId: new mongoose.Types.ObjectId(schoolId),
        name: 'Monthly progress',
        type: 'monthly',
        language: 'en',
        customPrompt: 'Write a short report.',
        variables: [],
        createdBy: new mongoose.Types.ObjectId(TEACHER_1)
    });
    doc.save = async () => doc;
    doc.deleteOne = async () => doc;
    return doc;
};

test('template update succeeds for the owning school when user.school is populated', async () => {
    ReportTemplate.findById = () => Promise.resolve(templateDoc());
    const req = {
        user: { ...teacherUser(TEACHER_1), school: populatedSchool(SCHOOL_A) },
        params: { id: TEMPLATE_1 },
        body: { name: 'Renamed' },
        schoolId: SCHOOL_A
    };
    const res = makeRes();
    await invoke(updateReportTemplate, req, res);
    assert.equal(res.statusCode, 200, JSON.stringify(res.body));
    assert.equal(res.body.data.name, 'Renamed');
});

test('template update stays denied for another school', async () => {
    ReportTemplate.findById = () => Promise.resolve(templateDoc(SCHOOL_B));
    const req = {
        user: { ...teacherUser(TEACHER_1), school: populatedSchool(SCHOOL_A) },
        params: { id: TEMPLATE_1 },
        body: { name: 'Renamed' },
        schoolId: SCHOOL_A
    };
    const res = makeRes();
    await invoke(updateReportTemplate, req, res);
    assert.equal(res.statusCode, 403);
});

test('template delete succeeds for the owning school when user.school is populated', async () => {
    ReportTemplate.findById = () => Promise.resolve(templateDoc());
    const req = {
        user: { ...teacherUser(TEACHER_1), school: populatedSchool(SCHOOL_A) },
        params: { id: TEMPLATE_1 },
        schoolId: SCHOOL_A
    };
    const res = makeRes();
    await invoke(deleteReportTemplate, req, res);
    assert.equal(res.statusCode, 200, JSON.stringify(res.body));
    assert.equal(res.body.success, true);
});

test('template delete stays denied for another school', async () => {
    ReportTemplate.findById = () => Promise.resolve(templateDoc(SCHOOL_B));
    const req = {
        user: { ...teacherUser(TEACHER_1), school: populatedSchool(SCHOOL_A) },
        params: { id: TEMPLATE_1 },
        schoolId: SCHOOL_A
    };
    const res = makeRes();
    await invoke(deleteReportTemplate, req, res);
    assert.equal(res.statusCode, 403);
});

/* ------------------------------------------------------------------ */
/* F24 (partial) — the draft list validates its query at the boundary  */
/* ------------------------------------------------------------------ */

const draftListRequest = (query) => ({
    user: teacherUser(TEACHER_1),
    query,
    schoolId: SCHOOL_A
});

const withDraftListSpies = (run) => {
    let queried = false;
    ReportDraft.find = () => { queried = true; return chain([]); };
    ReportDraft.countDocuments = async () => 0;
    return run(() => queried);
};

test('draft list rejects a non-string status', async () => {
    const res = makeRes();
    await withDraftListSpies(async (wasQueried) => {
        await invoke(getReportDrafts, draftListRequest({ status: ['sent'] }), res);
        assert.equal(res.statusCode, 400, JSON.stringify(res.body));
        assert.equal(wasQueried(), false, 'an invalid filter must not reach the database');
    });
});

test('draft list rejects a status outside the enum', async () => {
    const res = makeRes();
    await invoke(getReportDrafts, draftListRequest({ status: 'archived' }), res);
    assert.equal(res.statusCode, 400, JSON.stringify(res.body));
    assert.match(res.body.message, /archived/);
});

test('draft list rejects a non-string studentId', async () => {
    const res = makeRes();
    await invoke(getReportDrafts, draftListRequest({ studentId: { $ne: null } }), res);
    assert.equal(res.statusCode, 400, JSON.stringify(res.body));
});

test('draft list rejects a studentId that is not an object id', async () => {
    const res = makeRes();
    await invoke(getReportDrafts, draftListRequest({ studentId: 'not-an-id' }), res);
    assert.equal(res.statusCode, 400, JSON.stringify(res.body));
});

test('draft list rejects a limit above 100', async () => {
    const res = makeRes();
    await invoke(getReportDrafts, draftListRequest({ limit: '500' }), res);
    assert.equal(res.statusCode, 400, JSON.stringify(res.body));
});

test('draft list rejects a page that is not a positive number', async () => {
    const res = makeRes();
    await invoke(getReportDrafts, draftListRequest({ page: 'abc' }), res);
    assert.equal(res.statusCode, 400, JSON.stringify(res.body));
});

test('draft list accepts valid filters and scopes them to the school', async () => {
    let capturedQuery = null;
    ReportDraft.find = (query) => { capturedQuery = query; return chain([]); };
    ReportDraft.countDocuments = async () => 0;
    ReportDraft.updateMany = async () => ({ modifiedCount: 0 });
    const res = makeRes();
    await invoke(getReportDrafts, draftListRequest({ status: 'sent', studentId: STUDENT_1, page: '2', limit: '25' }), res);
    assert.equal(res.statusCode, 200, JSON.stringify(res.body));
    assert.equal(capturedQuery.status, 'sent');
    assert.equal(String(capturedQuery.student), STUDENT_1);
    assert.deepEqual(res.body.data.pagination, { page: 2, limit: 25, total: 0, pages: 0 });
});