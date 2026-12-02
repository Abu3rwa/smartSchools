import test from 'node:test';
import assert from 'node:assert/strict';
import Assignment from '../models/Assignment.js';
import AssignmentType from '../models/AssignmentType.js';
import Class from '../models/Class.js';
import Grade from '../models/Grade.js';
import { updateAssignment } from '../controllers/assignmentController.js';
import { sanitizeInAppQuizQuestions } from '../services/inAppQuizService.js';

const rawQuestions = [
    {
        questionText: 'Which number makes 100 with 40?',
        questionType: 'multiple_choice',
        options: [{ text: '50' }, { text: '60' }, { text: '70' }],
        correctAnswer: 'B'
    },
    {
        questionText: '90 - 10 = 80',
        questionType: 'true_false',
        correctAnswer: 'true'
    }
];

const quizType = {
    _id: 'type-quiz',
    key: 'quiz',
    name: 'Quiz',
    gradebookCategory: 'quiz',
    defaults: { maxMarks: 10, allowLateSubmission: true, notifyOnAssign: true, notifyOnGrade: true }
};

const classDoc = {
    _id: 'class-1',
    academicYear: '2026-2027',
    subjects: [{ subject: 'subject-1', teacher: 'teacher-1' }],
    classTeacher: 'teacher-1'
};

const publishedQuizAssignment = () => {
    const { questions } = sanitizeInAppQuizQuestions(rawQuestions);
    return {
        _id: 'assignment-1',
        school: 'school-1',
        class: 'class-1',
        subject: 'subject-1',
        academicYear: '2026-2027',
        status: 'published',
        title: 'Bonds to 100 - Quiz',
        instructions: '',
        assignmentType: 'type-quiz',
        assignmentTypeKey: 'quiz',
        assignmentTypeName: 'Quiz',
        maxMarks: questions.length,
        isGraded: true,
        notifyOnAssign: true,
        notifyOnGrade: true,
        notifyAudience: 'both',
        scope: 'class',
        studentIds: [],
        lessonPlanIds: [],
        links: [],
        attachments: [],
        metadata: {
            inAppQuiz: {
                questions,
                questionCount: questions.length,
                gradebookCategory: 'quiz',
                resultsVisibility: 'manual_release',
                standardAssignmentId: 'quiz-1',
                maxMarks: questions.length
            }
        },
        assignedDate: new Date(),
        dueDate: null,
        publishedAt: new Date(),
        save: async function save() { return this; }
    };
};

const mockUpdateDeps = (t, assignment) => {
    t.mock.method(AssignmentType, 'bulkWrite', async () => ({}));
    t.mock.method(Assignment, 'findOne', async () => assignment);
    t.mock.method(Class, 'findOne', async () => classDoc);
    t.mock.method(AssignmentType, 'findOne', async () => quizType);
    t.mock.method(Grade, 'exists', async () => null);
    t.mock.method(Assignment, 'findById', () => ({
        populate() { return this; },
        lean: async () => assignment
    }));
};

const invoke = async (req) => {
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
    await updateAssignment(req, response, (error) => rejectDone(error));
    await done;
    return response;
};

const editRequest = (body) => ({
    schoolId: 'school-1',
    user: { role: 'admin', _id: 'admin-1' },
    params: { id: 'assignment-1' },
    body
});

test('editing a published in-app quiz assignment keeps the link to its existing quiz', async (t) => {
    const assignment = publishedQuizAssignment();
    mockUpdateDeps(t, assignment);

    // The edit form re-sends the quiz block without the server-owned quiz id.
    const response = await invoke(editRequest({
        title: 'Bonds to 100 - Quiz (updated)',
        metadata: {
            inAppQuiz: {
                questions: rawQuestions,
                gradebookCategory: 'quiz',
                resultsVisibility: 'manual_release'
            }
        }
    }));

    assert.equal(response.statusCode, 200, response.body?.message);
    assert.equal(assignment.title, 'Bonds to 100 - Quiz (updated)');
    assert.equal(assignment.metadata.inAppQuiz.standardAssignmentId, 'quiz-1');
    assert.equal(assignment.metadata.inAppQuiz.questionCount, 2);
    assert.equal(assignment.metadata.inAppQuiz.resultsVisibility, 'manual_release');
});

test('a published in-app quiz still refuses changed questions', async (t) => {
    const assignment = publishedQuizAssignment();
    mockUpdateDeps(t, assignment);

    const response = await invoke(editRequest({
        metadata: {
            inAppQuiz: {
                questions: [{ ...rawQuestions[0], questionText: 'A different question?' }, rawQuestions[1]],
                gradebookCategory: 'quiz'
            }
        }
    }));

    assert.equal(response.statusCode, 400);
    assert.match(response.body.message, /cannot be changed after it is published/i);
    assert.equal(assignment.metadata.inAppQuiz.standardAssignmentId, 'quiz-1');
});
