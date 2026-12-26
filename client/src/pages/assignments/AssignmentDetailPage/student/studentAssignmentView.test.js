import test from 'node:test';
import assert from 'node:assert/strict';
import { orderedQuestions, studentAssignmentView } from './studentAssignmentView.js';

const now = new Date(2026, 11, 26, 20).getTime();
const day = (date) => `${date}T00:00:00.000Z`;
const FORM_URL = 'https://docs.google.com/forms/d/e/abc/viewform';
const view = (assignment) => studentAssignmentView({ id: 'a1', status: 'published', students: [{ id: 's1' }], ...assignment }, now);
const pick = (assignment, ...keys) => { const page = view(assignment); return keys.map((key) => page[key]); };

const form = (more = {}, { result = {}, student = {} } = {}) => ({
  googleForm: { responderUri: FORM_URL }, googleFormSync: { status: 'awaiting' },
  resultAvailability: { state: 'awaiting_sync', ...result }, students: [{ id: 's1', resultState: 'awaiting_sync', ...student }], ...more
});
const sentForm = (more = {}, submission = {}, result = {}) => form(more, {
  result: { state: 'submitted', ...result }, student: { resultState: 'submitted', submission: { status: 'submitted', submittedAt: '2026-12-20T10:00:00Z', ...submission } }
});
const quiz = (result = {}, more = {}) => ({
  inAppQuiz: { standardAssignmentId: 'q1', questionCount: 5 }, practiceAssignmentId: 'q1',
  resultAvailability: { state: 'not_started', isReleased: false, submittedAt: null, releasedAt: null, ...result }, ...more
});

test('a Google Form that the app has not received opens in Google', () => {
  assert.deepEqual(pick(form(), 'kind', 'stage', 'action', 'url'), ['form', 'todo', 'open', FORM_URL]);
  for (const responderUri of ['', 'https://evil.example/forms/d/1', 'javascript:alert(1)', 'https://docs.google.com/document/d/1', 'https://a:b@docs.google.com/forms/d/1']) {
    assert.deepEqual(pick(form({ googleForm: { responderUri } }), 'stage', 'action', 'url'), ['todo', null, ''], responderUri);
  }
});

test('answers that arrived wait for the teacher, each with its reason', () => {
  assert.deepEqual(pick(sentForm(), 'stage', 'action', 'reason', 'isLate'), ['sent', null, 'check', false]);
  assert.equal(view(sentForm({ googleFormSync: { status: 'failed' } })).reason, 'failed');
  assert.equal(view(sentForm({}, {}, { state: 'changed' })).reason, 'changed');
});

test('answers are late only after the whole finish day', () => {
  const late = (submittedAt) => view(sentForm({ dueDate: day('2026-12-20') }, { status: 'late', submittedAt })).isLate;
  assert.equal(late('2026-12-20T10:00:00Z'), false);
  assert.equal(late('2026-12-21T10:00:00Z'), true);
});

test('a marked form shows the mark, the comment and, when it was sent, the questions', () => {
  const grade = { marks: 0, maxMarks: 5, remarks: ' Look again. ' };
  const marked = form({}, { student: { grade, resultState: 'graded', submission: { status: 'submitted' } } });
  assert.deepEqual(pick(marked, 'stage', 'mark', 'comment', 'showsQuestions'), ['marked', { score: 0, max: 5 }, 'Look again.', true]);
  assert.deepEqual(pick(form({}, { student: { grade } }), 'stage', 'showsQuestions'), ['marked', false]);
});

test('a closed form can be sent late only when the teacher allows it', () => {
  const past = { dueDate: day('2026-12-20') };
  assert.deepEqual(pick(form(past), 'stage', 'action', 'isPast'), ['closed', null, true]);
  assert.deepEqual(pick(form({ ...past, allowLateSubmission: true }), 'stage', 'action', 'isPast', 'canSendLate'), ['todo', 'open', true, true]);
  assert.deepEqual(pick(form({ status: 'closed' }), 'stage', 'isPast'), ['closed', false]);
});

test('an in-app quiz starts, goes on, waits, closes and shows its mark', () => {
  assert.deepEqual(pick(quiz(), 'kind', 'stage', 'action', 'quizId'), ['quiz', 'todo', 'start', 'q1']);
  assert.equal(view(quiz({ state: 'in_progress' })).action, 'continue');
  assert.deepEqual(pick(quiz({ state: 'awaiting_release' }), 'stage', 'reason'), ['sent', 'release']);
  assert.deepEqual(pick(quiz({ state: 'released' }), 'stage', 'reason'), ['sent', 'release']);
  assert.deepEqual(pick(quiz({ state: 'released', isReleased: true, submittedAt: day('2026-12-20'), score: 4, maxScore: 5 }), 'stage', 'mark', 'showsQuestions'), ['marked', { score: 4, max: 5 }, true]);
  assert.deepEqual(pick(quiz({}, { dueDate: day('2026-12-20'), allowLateSubmission: true }), 'stage', 'action'), ['closed', null]);
});

test('a quiz with instant results is not marked while the student still works on it', () => {
  assert.deepEqual(pick(quiz({ state: 'released', isReleased: true, score: 1, maxScore: 5 }), 'stage', 'action', 'mark'), ['todo', 'continue', null]);
});

test('practice has a start button, and work without an online part has none', () => {
  const practice = { assignmentType: { key: 'standard_assignment' } };
  assert.deepEqual(pick(practice, 'kind', 'action'), ['practice', 'practice']);
  assert.equal(view({ ...practice, dueDate: day('2026-12-20') }).action, 'practice');
  assert.deepEqual(pick({ ...practice, status: 'closed' }, 'stage', 'action'), ['closed', null]);
  assert.deepEqual(pick({ assignmentType: { key: 'homework' } }, 'kind', 'stage', 'action'), ['plain', 'todo', null]);
  assert.equal(view({ dueDate: day('2026-12-20') }).stage, 'closed');
  assert.equal(view({ students: [{ grade: { marks: 8, maxMarks: 10 } }] }).stage, 'marked');
});

test('the finish day is today, tomorrow or a date, and only when there is one', () => {
  assert.equal(view({}).due, null);
  for (const [date, when, isPast] of [['2026-12-26', 'today', false], ['2026-12-27', 'tomorrow', false], ['2026-12-30', 'on', false], ['2026-12-25', 'on', true]]) {
    const page = view({ dueDate: day(date) });
    assert.deepEqual([page.due.when, page.isPast], [when, isPast], date);
  }
});

test('mistakes come first, and every question keeps its own number and label', () => {
  const question = (more) => ({ questionType: 'multiple_choice', questionText: 'Q', studentAnswer: 'x', ...more });
  const list = orderedQuestions([
    question({ isCorrect: true, score: 1 }),
    question({ isCorrect: null, score: null }),
    question({ isCorrect: false, score: 0 }),
    question({ questionType: 'short_answer', isCorrect: false, score: 1, maxScore: 2, feedback: 'Add a reason.' }),
    question({ isCorrect: false, score: 0, feedback: 'You matched 1 of 3 pairs.' }),
    question({ isCorrect: null, score: null, studentAnswer: '' }),
    question({ requiresTeacherReview: true, isCorrect: false, correctAnswer: 'KEY' })
  ]);
  assert.deepEqual(list.map(({ number, state }) => [number, state]), [
    [3, 'again'], [4, 'partly'], [5, 'partly'], [6, 'none'], [2, 'waiting'], [7, 'waiting'], [1, 'right']
  ]);
  assert.deepEqual([list[1].points, list[1].comment, list[2].comment], [{ score: 1, max: 2 }, 'Add a reason.', '']);
  assert.deepEqual(orderedQuestions(undefined), []);
});
