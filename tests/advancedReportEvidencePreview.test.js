import test from 'node:test';
import assert from 'node:assert/strict';
import { format } from 'date-fns';

import Student from '../models/Student.js';
import Teacher from '../models/Teacher.js';
import Class from '../models/Class.js';
import TeacherPeriodAssignment from '../models/TeacherPeriodAssignment.js';
import { ReportProfile } from '../models/ReportProfile.js';
import { ReportDraft } from '../models/ReportDraft.js';
import gradeService from '../services/gradeService.js';
import aiService from '../services/aiservice.js';
import { previewReportEvidence } from '../controllers/advancedReportingController.js';

const SCHOOL_A = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const SCHOOL_B = 'bbbbbbbbbbbbbbbbbbbbbbbb';
const TEACHER_1 = 'cccccccccccccccccccccccc';
const STUDENT_1 = 'eeeeeeeeeeeeeeeeeeeeeeee';
const CLASS_1 = 'ffffffffffffffffffffffff';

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

const studentDoc = (school = SCHOOL_A) => ({
    _id: STUDENT_1,
    firstName: 'Test',
    lastName: 'Student',
    school: { _id: school, name: 'School' },
    currentClass: { _id: CLASS_1, name: 'Grade 5' },
    enrolledClasses: [CLASS_1],
    user: { email: 'student@family.test' }
});

// The teacher genuinely has access to this student's class.
const grantAccess = () => {
    Student.findOne = () => chain({ currentClass: CLASS_1, enrolledClasses: [CLASS_1] });
    Teacher.findOne = () => chain({ _id: '999999999999999999999999', user: TEACHER_1 });
    Teacher.findById = () => chain({ user: TEACHER_1, assignedClasses: [] });
    Class.find = () => chain([CLASS_1]);
    TeacherPeriodAssignment.find = () => chain([]);
    ReportProfile.resolveEffective = async () => null;
};

const baseReq = (body = {}) => ({
    user: teacherUser(),
    schoolId: SCHOOL_A,
    body: {
        studentId: STUDENT_1,
        reportType: 'monthly',
        sources: ['grades'],
        ...body
    }
});

// A passed pre-check must never spend credits or leave a draft behind.
const spyOnGeneration = () => {
    const calls = { ai: 0, drafts: 0 };
    aiService.generateAdvancedReport = async () => {
        calls.ai += 1;
        throw new Error('preview must not call the AI');
    };
    ReportDraft.create = async () => {
        calls.drafts += 1;
        throw new Error('preview must not create a draft');
    };
    return calls;
};

/* ------------------------------------------------------------------ */
/* Route guard: same roles as generation                               */
/* ------------------------------------------------------------------ */

test('the evidence pre-check route exists and denies report_viewer', async () => {
    const { default: router } = await import('../routes/advancedReportRoutes.js');
    const layer = router.stack.find(
        (l) => l.route?.path === '/evidence-preview' && l.route.methods.post
    );
    assert.ok(layer, 'evidence-preview route exists');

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
/* R18 — counts and statuses per source, no AI, no draft               */
/* ------------------------------------------------------------------ */

test('the pre-check reports each source without spending AI or creating a draft', async () => {
    const calls = spyOnGeneration();
    Student.findById = () => chain(studentDoc());
    grantAccess();
    gradeService.getStudentGradesByDateRange = async () => [
        {
            marks: 8,
            maxMarks: 10,
            subject: { name: 'Math' },
            gradeType: 'quiz',
            date: new Date('2026-11-05')
        }
    ];

    const res = makeRes();
    await invoke(previewReportEvidence, baseReq(), res);

    assert.equal(res.statusCode, 200, JSON.stringify(res.body));
    assert.equal(res.body.success, true);
    const data = res.body.data;
    assert.deepEqual(data.availableSources, ['grades']);
    assert.deepEqual(data.failedSources, []);
    assert.equal(data.sources.grades.status, 'ok');
    assert.ok(data.sources.grades.recordCount >= 1);
    assert.equal(data.period, format(new Date(), 'MMMM yyyy'));
    assert.equal(data.reportType, 'monthly');
    assert.ok(data.dateRange.startDate);
    assert.equal(calls.ai, 0, 'the AI must never run for a pre-check');
    assert.equal(calls.drafts, 0, 'a pre-check must not create a draft');
});

test('a source that cannot be read is reported as failed, not empty', async () => {
    spyOnGeneration();
    Student.findById = () => chain(studentDoc());
    grantAccess();
    gradeService.getStudentGradesByDateRange = async () => {
        throw new Error('MongoNetworkError: mongodb://internal-host:27017 timeout');
    };

    const res = makeRes();
    await invoke(previewReportEvidence, baseReq(), res);

    assert.equal(res.statusCode, 200, JSON.stringify(res.body));
    const data = res.body.data;
    assert.deepEqual(data.failedSources, ['grades']);
    assert.deepEqual(data.noDataSources, []);
    assert.equal(data.sources.grades.status, 'failed');
    // The raw collector error can carry connection details; it must not reach
    // the client.
    assert.doesNotMatch(JSON.stringify(res.body), /mongodb:\/\//);
    assert.match(data.sources.grades.error, /could not be read/);
});

test('a source that ran and found nothing is reported as no data', async () => {
    spyOnGeneration();
    Student.findById = () => chain(studentDoc());
    grantAccess();
    gradeService.getStudentGradesByDateRange = async () => [];

    const res = makeRes();
    await invoke(previewReportEvidence, baseReq(), res);

    assert.equal(res.statusCode, 200, JSON.stringify(res.body));
    assert.deepEqual(res.body.data.noDataSources, ['grades']);
    assert.deepEqual(res.body.data.failedSources, []);
    assert.equal(res.body.data.sources.grades.status, 'no_data');
});

/* ------------------------------------------------------------------ */
/* R18 — same validation and access rules as generate                  */
/* ------------------------------------------------------------------ */

test('an unknown source is refused before any query runs', async () => {
    spyOnGeneration();
    let studentQueried = false;
    Student.findById = () => {
        studentQueried = true;
        return chain(studentDoc());
    };

    const res = makeRes();
    await invoke(
        previewReportEvidence,
        baseReq({ sources: ['grades', 'nonsense'] }),
        res
    );

    assert.equal(res.statusCode, 400, JSON.stringify(res.body));
    assert.equal(res.body.code, 'UNKNOWN_SOURCE');
    assert.equal(studentQueried, false);
});

test('the pre-check refuses a student in another school', async () => {
    spyOnGeneration();
    Student.findById = () => chain(studentDoc(SCHOOL_B));
    grantAccess();

    const res = makeRes();
    await invoke(previewReportEvidence, baseReq(), res);

    assert.equal(res.statusCode, 403);
    assert.equal(res.body.success, false);
});

test('the pre-check refuses a teacher without access to the student class', async () => {
    spyOnGeneration();
    Student.findById = () => chain(studentDoc());
    Teacher.findOne = () => chain(null);
    ReportProfile.resolveEffective = async () => null;

    const res = makeRes();
    await invoke(previewReportEvidence, baseReq(), res);

    assert.equal(res.statusCode, 403);
});

test('the pre-check refuses an empty source selection', async () => {
    spyOnGeneration();
    Student.findById = () => chain(studentDoc());
    grantAccess();
    let collectorRan = false;
    gradeService.getStudentGradesByDateRange = async () => {
        collectorRan = true;
        return [];
    };

    const res = makeRes();
    await invoke(previewReportEvidence, baseReq({ sources: [] }), res);

    assert.equal(res.statusCode, 400, JSON.stringify(res.body));
    assert.equal(collectorRan, false);
});
