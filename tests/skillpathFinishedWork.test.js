import test from 'node:test';
import assert from 'node:assert/strict';
import Assignment from '../models/Assignment.js';
import AssignmentType from '../models/AssignmentType.js';
import CurriculumUnitAssessment from '../models/CurriculumUnitAssessment.js';
import GamePack from '../models/GamePack.js';
import GoogleFormGrading from '../models/GoogleFormGrading.js';
import GoogleFormQuestionStandard from '../models/GoogleFormQuestionStandard.js';
import GoogleFormSubmission from '../models/GoogleFormSubmission.js';
import Grade from '../models/Grade.js';
import LiveLesson from '../models/LiveLesson.js';
import LiveSession from '../models/LiveSession.js';
import SkillpathDraft from '../models/SkillpathDraft.js';
import Standard from '../models/Standard.js';
import StandardAssignment from '../models/StandardAssignment.js';
import StandardQuestionPool from '../models/StandardQuestionPool.js';
import StandardsGradebookEntry from '../models/StandardsGradebookEntry.js';
import { createDraftFromFinishedWork, finishedWork, publishDraftQuestions } from '../controllers/skillpathTeacherController.js';
import { googleFormWorkState, inAppWorkState, isExamTitle, liveLessonWorkState } from '../services/skillpath/finishedWork.js';
import { call, id } from './helpers/memoryDb.js';
import { createSkillpathSchool } from './helpers/skillpathSchool.js';

const school = createSkillpathSchool([
    Assignment, AssignmentType, CurriculumUnitAssessment, GoogleFormGrading, GoogleFormQuestionStandard, GoogleFormSubmission, Grade,
    LiveLesson, LiveSession, StandardQuestionPool, StandardsGradebookEntry
]);
const { db, ids, students } = school;
const scope = { classId: String(ids.five), subjectId: String(ids.ela) };
const DAY = 86400000;
const ago = (days) => new Date(Date.now() - days * DAY);
const later = (days) => new Date(Date.now() + days * DAY);

const general = id();
const quizId = id();
const wrapperId = id();
const formId = id();
const lessonId = id();

const pool = (assignment, questions, standard = general) => ({ _id: id(), school: ids.school, assignment, standard, class: ids.five, subject: ids.ela, questions });
const question = (extra) => ({ _id: id(), questionType: 'multiple_choice', questionText: 'Which word is a noun?', options: [{ label: 'A', text: 'run' }, { label: 'B', text: 'desk' }], correctAnswer: 'B', ...extra });
const quiz = (extra = {}) => ({
    _id: quizId, school: ids.school, class: ids.five, subject: ids.ela, standard: general, title: 'Nouns quiz', isActive: true, gradebookCategory: 'quiz',
    practiceConfig: { sessionType: 'assessment', availability: { endAt: ago(2) } }, assessmentConfig: { resultsVisibility: 'manual_release' },
    questionWorkflow: { requireApprovalBeforeStudentAccess: false, status: 'published' }, ...extra
});

const setUp = () => {
    school.reset();
    db.seedRaw(Standard, { _id: general, school: ids.school, code: 'GENERAL-ENG-5', name: 'General', description: 'General', subject: ids.ela, gradeLevel: 5, category: 'general_assessment', isActive: true });
    db.seedRaw(StandardAssignment, quiz());
    db.seedRaw(Assignment, { _id: wrapperId, school: ids.school, class: ids.five, subject: ids.ela, title: 'Nouns quiz', status: 'closed', assignmentTypeKey: 'quiz', metadata: { inAppQuiz: { standardAssignmentId: String(quizId) } } });
    db.seedRaw(StandardQuestionPool, pool(quizId, [
        question({ standard: ids.nouns }),
        question({ questionText: 'Go in the past is {{b1}}.', questionType: 'fill_in_blank', options: [], blanks: [{ id: 'b1', accepts: ['went'] }], correctAnswer: 'b1::went' }),
        question({ questionText: 'Write about a noun.', questionType: 'short_answer', options: [], correctAnswer: 'Any noun', standard: ids.nouns })
    ]));
    db.seedRaw(StandardsGradebookEntry,
        { _id: id(), school: ids.school, assignment: quizId, student: students[0]._id, status: 'released', studentMarks: 2, metadata: {} },
        { _id: id(), school: ids.school, assignment: quizId, student: students[1]._id, status: 'released', studentMarks: 1, metadata: {} });
};
const list = async () => (await call(finishedWork, school.teacher({ query: scope }))).body.data.work;
const add = (kind, workId) => call(createDraftFromFinishedWork, school.teacher({ body: { ...scope, kind, workId: String(workId) } }));

test('a finished quiz is offered with its question count and what is left out', async () => {
    setUp();
    const [work] = await list();
    assert.deepEqual([work.kind, work.title, work.type, work.questions, work.leftOut, work.draftId], ['in_app', 'Nouns quiz', 'quiz', 2, 1, null]);
});

test('adding a finished quiz copies its questions with their standards, and changes nothing else', async () => {
    setUp();
    const watched = [StandardAssignment, StandardQuestionPool, StandardsGradebookEntry, Assignment, Grade];
    const before = JSON.stringify(watched.map((model) => db.rows(model)));
    const res = await add('in_app', quizId);
    assert.equal(res.statusCode, 201);
    const { draft } = res.body.data;
    assert.equal(draft.leftOut, 1);
    assert.equal(draft.ready.length, 1);
    assert.equal(draft.ready[0].standardId, String(ids.nouns));
    assert.equal(draft.ready[0].answer, 'desk');
    // The question without its own standard waits for one.
    assert.deepEqual(draft.problems.map((row) => row.problems[0].kind), ['standard']);
    await call(publishDraftQuestions, school.teacher({ params: { id: draft._id }, body: { expected: 0 } }));
    assert.equal(JSON.stringify(watched.map((model) => db.rows(model))), before);

    // Nothing about any student is copied.
    const saved = JSON.stringify([db.rows(SkillpathDraft), db.rows(GamePack)]);
    students.forEach((student) => assert.equal(saved.includes(String(student._id)), false));
    assert.equal(db.rows(GamePack)[0].items[0].sourceRef.workId, String(quizId));
});

test('adding the same work again adds nothing, even pressed twice at once', async () => {
    setUp();
    const [first, second] = await Promise.all([add('in_app', quizId), add('in_app', quizId)]);
    assert.equal(first.body.data.draft._id, second.body.data.draft._id);
    const third = await add('in_app', quizId);
    assert.equal(third.body.data.reopened, true);
    assert.equal(db.rows(SkillpathDraft).length, 1);
    const [work] = await list();
    assert.equal(work.draftId, first.body.data.draft._id);
});

test('open work, hidden results, waiting marks, unit tests and tests are never offered, not even by id', async () => {
    const cases = [
        ['open', () => { db.rows(StandardAssignment)[0].practiceConfig.availability.endAt = later(1); }],
        ['hidden results', () => { db.rows(StandardsGradebookEntry)[1].status = 'submitted'; }],
        ['waiting mark', () => { db.rows(StandardsGradebookEntry)[1].metadata = { pendingReviewCount: 1 }; }],
        ['deleted', () => { db.rows(StandardAssignment)[0].isActive = false; }],
        ['test type', () => { db.rows(Assignment)[0].assignmentTypeKey = 'test'; }],
        ['exam category', () => { db.rows(StandardAssignment)[0].gradebookCategory = 'midterm_exam'; }],
        ['named a test', () => { db.rows(StandardAssignment)[0].title = 'Unit 1 Test'; }],
        ['unit test on the map', () => { db.seedRaw(CurriculumUnitAssessment, { _id: id(), school: ids.school, class: ids.five, subject: ids.ela, role: 'unit_test', standardAssignment: quizId }); }],
        ['another class', () => { db.rows(StandardAssignment)[0].class = ids.three; }]
    ];
    for (const [name, change] of cases) {
        setUp();
        change();
        assert.deepEqual(await list(), [], name);
        assert.equal((await add('in_app', quizId)).statusCode, 409, name);
        assert.equal(db.rows(SkillpathDraft).length, 0, name);
    }
});

test('a finished practice homework keeps the standard it was made for', async () => {
    setUp();
    const homework = id();
    db.seedRaw(StandardAssignment, quiz({ _id: homework, title: 'Past tense homework', standard: ids.verbs, gradebookCategory: null, dueDate: ago(3), practiceConfig: { sessionType: 'homework', availability: {} }, assessmentConfig: { resultsVisibility: 'immediate' } }));
    db.seedRaw(StandardQuestionPool, pool(homework, [question({ questionText: 'Which verb is in the past?' })], ids.verbs));
    const work = (await list()).find((entry) => entry.workId === String(homework));
    assert.equal(work.type, 'homework');
    const { draft } = (await add('in_app', homework)).body.data;
    assert.equal(draft.ready[0].standardId, String(ids.verbs));
});

const seedForm = (extra = {}) => {
    db.seedRaw(Assignment, {
        _id: formId, school: ids.school, class: ids.five, subject: ids.ela, title: 'Verbs form', status: 'closed', assignmentTypeKey: 'google_form', dueDate: ago(3),
        metadata: { googleForm: { questions: [
            { questionId: 'f1', type: 'multiple_choice', title: 'Which verb is in the past?', options: ['walk', 'walked'], correctAnswer: 'walked', points: 1 },
            { questionId: 'f2', type: 'true_false', title: 'Ran is a past form.', options: ['True', 'False'], correctAnswer: 'True', points: 1 },
            { questionId: 'f3', type: 'short_answer', title: 'Why?', options: [], correctAnswer: '', points: 1 }
        ] } }, ...extra
    });
    db.seedRaw(GoogleFormQuestionStandard, { _id: id(), school: ids.school, assignment: formId, questionId: 'f1', standard: ids.verbs });
    db.seedRaw(GoogleFormSubmission, { _id: id(), school: ids.school, assignment: formId, student: students[0]._id });
    db.seedRaw(Grade, { _id: id(), school: ids.school, assignment: formId, student: students[0]._id });
};

test('a marked Google Form is offered with its tagged standards; written answers are left out', async () => {
    setUp();
    seedForm();
    const work = (await list()).find((entry) => entry.kind === 'google_form');
    assert.deepEqual([work.questions, work.leftOut, work.type], [2, 1, 'quiz']);
    const { draft } = (await add('google_form', formId)).body.data;
    assert.deepEqual(draft.ready.map((row) => row.standardId), [String(ids.verbs)]);
    assert.deepEqual(draft.problems.map((row) => [row.type, row.problems[0].kind]), [['true_false', 'standard']]);
});

test('a Google Form waits until it is closed and every response is marked', () => {
    const assignment = { status: 'closed', assignmentTypeKey: 'google_form', title: 'Form', dueDate: ago(3), metadata: { googleForm: { questions: [{}] } } };
    const submissions = [{ student: 'a' }];
    const grades = [{ student: 'a' }];
    const state = (extra) => googleFormWorkState({ assignment, submissions, grades, ...extra });
    assert.equal(state().offered, true);
    assert.equal(state({ grades: [] }).reason, 'not_released');
    assert.equal(state({ gradings: [{ student: 'a', status: 'pending' }] }).reason, 'not_released');
    assert.equal(state({ submissions: [] }).reason, 'not_released');
    assert.equal(state({ assignment: { ...assignment, status: 'published', dueDate: later(1) } }).reason, 'open');
    assert.equal(state({ assignment: { ...assignment, status: 'published', allowLateSubmission: true } }).reason, 'open');
    assert.equal(state({ assignment: { ...assignment, status: 'published' } }).offered, true);
    assert.equal(state({ typeCategory: 'final_exam' }).reason, 'exam_or_other');
});

test('a live lesson offers only the questions whose results were shown', async () => {
    setUp();
    const slide = (slideId, extra) => ({ _id: slideId, type: 'question', question: { kind: 'mcq', prompt: `Question ${slideId}?`, options: [{ id: 'a', text: 'one' }, { id: 'b', text: 'two' }], correctOptionId: 'b', standardId: ids.nouns, ...extra } });
    db.seedRaw(LiveLesson, { _id: lessonId, school: ids.school, subjectId: ids.ela, title: 'Nouns lesson' });
    db.seedRaw(LiveSession, {
        _id: id(), school: ids.school, classId: ids.five, lessonId, status: 'ended', endedAt: ago(1), replayAvailable: false, revealedSlideIds: ['s1', 's3', 's4'],
        rosterSnapshot: [{ studentId: 'x', name: 'Hidden Name' }],
        lessonSnapshot: { title: 'Nouns lesson', slides: [
            slide('s1'), slide('s2'), slide('s3', { kind: 'text' }),
            { ...slide('s4', { kind: 'tf', options: [{ id: 'true', text: 'True' }, { id: 'false', text: 'False' }], correctOptionId: 'false', standardId: null }), speakerNotes: 'Standard: DEMO.5.V.1' },
            { _id: 's5', type: 'content' }
        ] }
    });
    const work = (await list()).find((entry) => entry.kind === 'live_lesson');
    assert.deepEqual([work.questions, work.leftOut], [2, 1]);
    const { draft } = (await add('live_lesson', lessonId)).body.data;
    assert.deepEqual(draft.ready.map((row) => [row.type, row.answer, row.standardId]), [
        ['multiple_choice', 'two', String(ids.nouns)], ['true_false', 'False', String(ids.verbs)]
    ]);
    assert.equal(JSON.stringify(db.rows(SkillpathDraft)).includes('Hidden Name'), false);
});

test('a lesson still running, or one with nothing shown, is not offered', () => {
    const snapshot = { title: 'Lesson', slides: [{ _id: 's1', question: { kind: 'mcq' } }] };
    assert.equal(liveLessonWorkState({ sessions: [{ status: 'live', lessonSnapshot: snapshot, revealedSlideIds: ['s1'] }] }).reason, 'open');
    assert.equal(liveLessonWorkState({ sessions: [{ status: 'ended', lessonSnapshot: snapshot, revealedSlideIds: [] }] }).reason, 'not_released');
    assert.equal(liveLessonWorkState({ sessions: [{ status: 'ended', lessonSnapshot: snapshot, revealedSlideIds: [], replayAvailable: true }] }).offered, true);
});

test('support work and grammar level tests are never offered', () => {
    const base = quiz({ practiceConfig: { sessionType: 'homework', availability: { endAt: ago(1) } }, assessmentConfig: { resultsVisibility: 'immediate' } });
    assert.equal(inAppWorkState({ work: base }).offered, true);
    assert.equal(inAppWorkState({ work: { ...base, supportLink: { reteachCycle: id() } } }).offered, false);
    assert.equal(inAppWorkState({ work: { ...base, practiceConfig: { ...base.practiceConfig, enableGrammarLeveling: true } } }).offered, false);
    assert.equal(inAppWorkState({ work: { ...base, practiceConfig: { ...base.practiceConfig, sessionType: 'assessment' } } }).offered, false);
    assert.equal(isExamTitle('امتحان الفصل'), true);
    assert.equal(isExamTitle('The latest news homework'), false);
});
