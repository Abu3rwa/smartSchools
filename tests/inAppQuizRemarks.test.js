import test from 'node:test';
import assert from 'node:assert/strict';
import Assignment from '../models/Assignment.js';
import Grade from '../models/Grade.js';
import Student from '../models/Student.js';
import StandardsGradebookEntry from '../models/StandardsGradebookEntry.js';
import {
    getAssignmentGradebook,
    saveInAppQuizRemarks
} from '../controllers/assignmentController.js';
import { stubNoMovedOnStudents } from './fixtures/yearStubs.js';

const quizAssignment = (overrides = {}) => ({
    _id: 'assignment-1',
    school: 'school-1',
    class: 'class-1',
    subject: 'subject-1',
    status: 'published',
    isGraded: true,
    maxMarks: 25,
    assignmentTypeKey: 'quiz',
    title: 'Bonds to 100 - Quiz',
    scope: 'class',
    excusedStudentIds: [],
    metadata: { inAppQuiz: { standardAssignmentId: 'quiz-1' } },
    ...overrides
});

const invoke = async (handler, req) => {
    const response = { statusCode: 200, body: null };
    let resolveDone;
    let rejectDone;
    const done = new Promise((resolve, reject) => {
        resolveDone = resolve;
        rejectDone = reject;
    });
    response.status = function setStatus(code) {
        this.statusCode = code;
        return this;
    };
    response.json = function sendJson(body) {
        this.body = body;
        resolveDone();
        return this;
    };
    await handler(req, response, (error) => rejectDone(error));
    await done;
    return response;
};

const adminReq = (extra = {}) => ({
    schoolId: 'school-1',
    user: { role: 'admin', _id: 'admin-1' },
    params: { id: 'assignment-1' },
    ...extra
});

const mockRoster = (t) => {
    stubNoMovedOnStudents(t);
    t.mock.method(Student, 'find', () => ({
        select: () => ({ lean: async () => [
            { _id: 'student-1', firstName: 'Baheej', lastName: 'Alhaj', studentId: 'S-1' },
            { _id: 'student-2', firstName: 'Areen', lastName: 'Hassan', studentId: 'S-2' }
        ] })
    }));
};

// Manual grade rows are looked up by `assignment`; the quiz's own rows by `standardAssignment`.
const mockGrades = (t, quizGradeRows) => {
    const filters = [];
    t.mock.method(Grade, 'find', (filter) => {
        filters.push(filter);
        const rows = filter.standardAssignment ? quizGradeRows : [];
        return { select: () => ({ lean: async () => rows }) };
    });
    return filters;
};

test('the gradebook shows quiz remarks and which students can get one', async (t) => {
    const assignment = quizAssignment();
    t.mock.method(Assignment, 'findOne', () => ({
        populate() { return this; },
        lean: async () => assignment
    }));
    mockRoster(t);
    const filters = mockGrades(t, [{ _id: 'grade-1', student: 'student-1', remarks: 'Great effort' }]);
    t.mock.method(StandardsGradebookEntry, 'find', () => ({
        select: () => ({ lean: async () => [
            { student: 'student-1', status: 'released', score: 16, maxScore: 25, metadata: { pendingReviewCount: 0 } },
            { student: 'student-2', status: 'submitted', score: 3, maxScore: 25, metadata: { pendingReviewCount: 1 } }
        ] })
    }));

    const response = await invoke(getAssignmentGradebook, adminReq());

    assert.equal(response.statusCode, 200);
    const [baheej, areen] = response.body.data.rows;
    assert.equal(baheej.grade.marks, 16);
    assert.equal(baheej.grade.remarks, 'Great effort');
    assert.equal(baheej.assessmentResult.canAddRemarks, true);
    assert.equal(areen.assessmentResult.canAddRemarks, false);
    const quizFilter = filters.find((filter) => filter.standardAssignment);
    assert.equal(quizFilter.school, 'school-1');
    assert.equal(quizFilter.gradingSource, 'standard_test');
});

const mockSaveDeps = (t, { assignment, quizGradeRows }) => {
    t.mock.method(Assignment, 'findOne', () => ({ lean: async () => assignment }));
    mockRoster(t);
    mockGrades(t, quizGradeRows);
    const updates = [];
    t.mock.method(Grade, 'updateOne', async (filter, update) => {
        updates.push({ filter, update });
        return { modifiedCount: 1 };
    });
    t.mock.method(Grade, 'findOneAndUpdate', async () => {
        throw new Error('quiz remarks must never write a manual grade row');
    });
    return updates;
};

test('saving quiz remarks updates only the remarks on the quiz grade row', async (t) => {
    const updates = mockSaveDeps(t, {
        assignment: quizAssignment(),
        quizGradeRows: [{ _id: 'grade-1', student: 'student-1', remarks: '' }]
    });

    const response = await invoke(saveInAppQuizRemarks, adminReq({
        body: { rows: [{ studentId: 'student-1', remarks: '  Well done, check Q4  ' }] }
    }));

    assert.equal(response.statusCode, 200, response.body?.message);
    assert.equal(response.body.data.savedCount, 1);
    assert.deepEqual(updates, [{
        filter: { _id: 'grade-1', school: 'school-1' },
        update: { $set: { remarks: 'Well done, check Q4' } }
    }]);
});

test('quiz remarks are refused before the score reaches the gradebook', async (t) => {
    const updates = mockSaveDeps(t, {
        assignment: quizAssignment(),
        quizGradeRows: [{ _id: 'grade-1', student: 'student-1', remarks: '' }]
    });

    const response = await invoke(saveInAppQuizRemarks, adminReq({
        body: { rows: [
            { studentId: 'student-1', remarks: 'Good' },
            { studentId: 'student-2', remarks: 'Pending' }
        ] }
    }));

    assert.equal(response.statusCode, 409);
    assert.deepEqual(response.body.studentIds, ['student-2']);
    assert.equal(updates.length, 0);
});

test('quiz remarks reject non-quiz assignments, other students and bad input', async (t) => {
    const updates = mockSaveDeps(t, {
        assignment: quizAssignment({ metadata: {} }),
        quizGradeRows: []
    });
    const notQuiz = await invoke(saveInAppQuizRemarks, adminReq({
        body: { rows: [{ studentId: 'student-1', remarks: 'x' }] }
    }));
    assert.equal(notQuiz.statusCode, 400);

    Assignment.findOne.mock.mockImplementation(() => ({ lean: async () => quizAssignment() }));
    const outsider = await invoke(saveInAppQuizRemarks, adminReq({
        body: { rows: [{ studentId: 'student-9', remarks: 'x' }] }
    }));
    assert.equal(outsider.statusCode, 400);

    const notText = await invoke(saveInAppQuizRemarks, adminReq({
        body: { rows: [{ studentId: 'student-1', remarks: { text: 'x' } }] }
    }));
    assert.equal(notText.statusCode, 400);

    const empty = await invoke(saveInAppQuizRemarks, adminReq({ body: { rows: [] } }));
    assert.equal(empty.statusCode, 400);
    assert.equal(updates.length, 0);
});

test('quiz remarks cannot reach another school\'s assignment', async (t) => {
    const updates = mockSaveDeps(t, { assignment: null, quizGradeRows: [] });

    const response = await invoke(saveInAppQuizRemarks, adminReq({
        body: { rows: [{ studentId: 'student-1', remarks: 'x' }] }
    }));

    assert.equal(response.statusCode, 404);
    assert.deepEqual(Assignment.findOne.mock.calls[0].arguments[0], { _id: 'assignment-1', school: 'school-1' });
    assert.equal(updates.length, 0);
});
