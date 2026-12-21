import test from 'node:test';
import assert from 'node:assert/strict';
import {
  answersByQuestion,

  approvePayload,
  approvableSuggested,
  canApproveStudent,
  defaultEdit,
  editKey,
  filterCounts,
  filterStudents,
  isDirty,
  neighbourStudent,
  normalizeGoogleForm,
  normalizeInAppReview,
  previewTotals,
  studentStats
} from './quizResponsesModel.js';

const shortAnswer = (overrides = {}) => ({
  attemptId: 'a1', questionKey: 'q1', number: 1, kind: 'short', type: 'short_answer',
  questionText: 'Which word joins the clauses?', points: 1, studentAnswer: 'but', isBlank: false,
  answerKeyDisplay: 'and', options: [], optionsMissing: false, result: 'waiting', earned: null,
  reviewStatus: 'pending', suggestion: null, approval: null, error: '', override: null, ...overrides
});
const objective = (overrides = {}) => ({
  attemptId: 'a2', questionKey: 'q2', number: 2, kind: 'objective', type: 'multiple_choice',
  questionText: 'Pick the preposition', points: 1, studentAnswer: 'A', isBlank: false,
  options: [{ label: 'A', text: 'cat', isChosen: true, isCorrect: false }, { label: 'B', text: 'onto', isChosen: false, isCorrect: true }],
  optionsMissing: false, result: 'incorrect', earned: 0, reviewStatus: null, suggestion: null, approval: null, ...overrides
});
const inAppData = (items) => ({
  assignment: { title: 'Quiz', maxMarks: 10, questionCount: 2 },
  questions: [{ key: 'q1', number: 1, kind: 'short', text: 'Which word joins the clauses?', points: 1 }],
  items
});
const student = (id, name, answers, extra = {}) => ({
  id, student: { name, studentId: `S-${id}` }, status: 'pending', needsReview: true, answers, totals: null, ...extra
});

test('the in-app adapter keeps each student in question order with their review state', () => {
  const model = normalizeInAppReview(inAppData([student('s1', 'Sam Lee', [shortAnswer(), objective()])]));
  assert.equal(model.source, 'in_app');
  assert.equal(model.header.maxMarks, 10);
  assert.equal(model.students[0].answers[0].id, 'a1');
  assert.equal(model.students[0].answers[0].expected, 'and');
  assert.equal(model.students[0].base.objectivePossible, 1);
  assert.equal(model.students[0].base.objectiveEarned, 0);
});

test('stats, filters and counts follow what still needs review', () => {
  const model = normalizeInAppReview(inAppData([
    student('s1', 'Sam Lee', [shortAnswer()]),
    student('s2', 'Dana Cole', [shortAnswer({ attemptId: 'b1', reviewStatus: 'approved', earned: 1, result: 'correct', approval: { score: 1, feedback: '' } })], { status: 'approved', needsReview: false }),
    student('s3', 'Omar Ali', [shortAnswer({ attemptId: 'c1', reviewStatus: 'suggested', suggestion: { score: 1, feedback: '', source: 'answer_key' } })], { status: 'suggested' })
  ]));
  const stats = studentStats(model.students);
  assert.equal(stats.responses, 3);
  assert.equal(stats.needsReview, 2);
  assert.equal(stats.suggested, 1);
  assert.equal(stats.toGrade, 1);
  assert.deepEqual(filterCounts(model.students), { all: 3, review: 2, late: 0 });
  assert.deepEqual(filterStudents(model.students, { filter: 'review' }).map((s) => s.id), ['s1', 's3']);
  assert.deepEqual(filterStudents(model.students, { search: 'dana' }).map((s) => s.id), ['s2']);
  assert.deepEqual(filterStudents(model.students, { search: 'S-s3' }).map((s) => s.id), ['s3']);
  assert.equal(neighbourStudent(model.students, 's2', 1).id, 's3');
  assert.equal(neighbourStudent(model.students, 's3', 1), null);
});

test('the score box starts at the approval, then the suggestion, and an old auto score is kept', () => {
  assert.equal(defaultEdit({ approval: { score: 0.5, feedback: 'ok' }, suggestion: { score: 1 } }).score, '0.5');
  assert.equal(defaultEdit({ approval: null, suggestion: { score: 1, feedback: 'Yes' } }).feedback, 'Yes');
  assert.equal(defaultEdit({ approval: null, suggestion: null, reviewStatus: 'auto', earned: 1 }).score, '1');
  assert.equal(defaultEdit({ approval: null, suggestion: null, reviewStatus: 'pending' }).score, '');
});

test('approval needs every typed answer scored in range, and a stale answer blocks it', () => {
  const model = normalizeInAppReview(inAppData([student('s1', 'Sam', [shortAnswer({ suggestion: { score: 0.5, feedback: '' }, reviewStatus: 'suggested' })])]));
  const [s1] = model.students;
  assert.equal(canApproveStudent(s1, new Map()), true);
  assert.equal(canApproveStudent(s1, new Map([[editKey('s1', 'a1'), { score: '2', feedback: '' }]])), false);
  assert.equal(canApproveStudent(s1, new Map([[editKey('s1', 'a1'), { score: '', feedback: '' }]])), false);
  const stale = normalizeInAppReview(inAppData([student('s1', 'Sam', [shortAnswer({ reviewStatus: 'stale', suggestion: { score: 1 } })])])).students[0];
  assert.equal(canApproveStudent(stale, new Map()), false);
});

test('totals preview from unsaved edits: objective + short answer, scaled to the max marks', () => {
  const model = normalizeInAppReview(inAppData([student('s1', 'Sam', [
    shortAnswer({ suggestion: { score: 0.5 }, reviewStatus: 'suggested' }),
    objective({ result: 'correct', earned: 1 })
  ])]));
  const [s1] = model.students;
  const saved = previewTotals(s1, new Map(), 10);
  assert.equal(saved.total.earned, 1.5);
  assert.equal(saved.scaled.score, 7.5);
  const edited = previewTotals(s1, new Map([[editKey('s1', 'a1'), { score: '1', feedback: '' }]]), 10);
  assert.equal(edited.shortAnswer.earned, 1);
  assert.equal(edited.total.earned, 2);
  assert.equal(edited.scaled.score, 10);
  assert.equal(isDirty(s1, new Map([[editKey('s1', 'a1'), { score: '1', feedback: '' }]])), true);
  assert.equal(isDirty(s1, new Map([[editKey('s1', 'a1'), { score: '0.5', feedback: '' }]])), false);
});

test('the approve payload names the source id each endpoint expects', () => {
  const inApp = normalizeInAppReview(inAppData([student('s1', 'Sam', [shortAnswer({ suggestion: { score: 1, feedback: 'Yes' }, reviewStatus: 'suggested' })])]));
  assert.deepEqual(approvePayload(inApp, inApp.students[0], new Map()), [{ attemptId: 'a1', score: 1, feedback: 'Yes' }]);
  const google = normalizeGoogleForm(googleResults());
  const g = google.students[0];
  const payload = approvePayload(google, g, new Map([[editKey(g.id, 'q-short'), { score: '1.5', feedback: 'Close' }]]));
  assert.deepEqual(payload, [{ questionId: 'q-short', score: 1.5, feedback: 'Close' }]);
});

test('approve-all-suggested picks only students whose typed answers all hold a suggestion', () => {
  const model = normalizeInAppReview(inAppData([
    student('ok', 'A', [shortAnswer({ reviewStatus: 'suggested', suggestion: { score: 1 } })], { status: 'suggested' }),
    student('mixed', 'B', [shortAnswer({ attemptId: 'm1', reviewStatus: 'suggested', suggestion: { score: 1 } }), shortAnswer({ attemptId: 'm2', reviewStatus: 'pending' })]),
    student('failed', 'C', [shortAnswer({ attemptId: 'f1', reviewStatus: 'failed', error: 'AI grading failed. Try again.' })], { status: 'failed' })
  ]));
  assert.deepEqual(model.students.filter(approvableSuggested).map((s) => s.id), ['ok']);
});

test('the by-question view groups every student under each typed question', () => {
  const model = normalizeInAppReview(inAppData([
    student('s1', 'Sam', [shortAnswer({ attemptId: 'a1' })]),
    student('s2', 'Dana', [shortAnswer({ attemptId: 'b1' })])
  ]));
  const groups = answersByQuestion(model, model.students);
  assert.equal(groups.length, 1);
  assert.deepEqual(groups[0].rows.map((row) => row.student.id), ['s1', 's2']);
  assert.equal(groups[0].rows[1].answer.id, 'b1');
});

function googleResults(overrides = {}) {
  return {
    assignment: {
      title: 'Grammar form', maxMarks: 10, class: { name: '5A' }, subject: { name: 'English' },
      googleForm: {
        questions: [
          { questionId: 'q-mc', title: 'Which word is a preposition?', type: 'multiple_choice', points: 1, options: ['cat', 'onto', 'jumped'], correctAnswer: 'onto' },
          { questionId: 'q-old', title: 'Old form question', type: 'multiple_choice', points: 1, options: [], correctAnswer: 'B' },
          { questionId: 'q-short', title: 'Explain why.', type: 'short_answer', points: 2, modelAnswer: 'Because.', rubric: '1 pt reason' }
        ]
      }
    },
    items: [{
      id: 'sub1', status: 'late', submittedAt: '2026-11-05T09:00:00Z', score: 0, possibleScore: 2,
      student: { id: 'st1', name: 'Sam Lee', studentId: 'S-1' },
      answers: [
        { questionId: 'q-mc', values: ['cat'], correct: false, score: 0 },
        { questionId: 'q-old', values: ['C'], correct: null, score: null },
        { questionId: 'q-short', values: ['It is because'], correct: null, score: null }
      ],
      gradingStatus: 'suggested',
      grading: { status: 'suggested', questions: [{ questionId: 'q-short', suggestedScore: 1.5, suggestedFeedback: 'Good start.', approvedScore: null }] },
      shortAnswerMax: 2, shortAnswerScore: null, totalScore: null, totalMax: 4,
      ...overrides
    }]
  };
}

test('Google Form: the marked paper shows the wrong pick red, the key green, and never guesses', () => {
  const model = normalizeGoogleForm(googleResults());
  const [s] = model.students;
  assert.equal(s.late, true);
  const [mc, old, short] = s.answers;
  assert.deepEqual(mc.options.map((o) => [o.text, o.isChosen, o.isCorrect]), [['cat', true, false], ['onto', false, true], ['jumped', false, false]]);
  assert.equal(mc.result, 'incorrect');
  assert.equal(old.optionsMissing, true);
  assert.equal(old.options.length, 0);
  assert.equal(old.result, 'neutral');
  assert.equal(short.kind, 'short');
  assert.equal(short.reviewStatus, 'suggested');
  assert.equal(short.suggestion.score, 1.5);
  assert.equal(short.suggestion.source, 'ai');
  assert.equal(short.result, 'waiting');
  assert.equal(s.needsReview, true);
});

test('Google Form: a right pick is green, a blank answer is not answered, an approved partial is partial', () => {
  const right = normalizeGoogleForm(googleResults({
    answers: [
      { questionId: 'q-mc', values: ['onto'], correct: true, score: 1 },
      { questionId: 'q-old', values: [], correct: null, score: null },
      { questionId: 'q-short', values: ['Because'], correct: null, score: null }
    ],
    gradingStatus: 'approved',
    grading: { status: 'approved', questions: [{ questionId: 'q-short', suggestedScore: 1, approvedScore: 1, approvedFeedback: 'ok' }] },
    shortAnswerScore: 1, totalScore: 2, score: 1
  })).students[0];
  assert.equal(right.answers[0].result, 'correct');
  assert.equal(right.answers[0].options.find((o) => o.isChosen).isCorrect, true);
  assert.equal(right.answers[1].result, 'not_answered');
  assert.equal(right.answers[2].result, 'partial');
  assert.equal(right.answers[2].reviewStatus, 'approved');
  assert.equal(right.status, 'approved');
  assert.equal(right.server.total.earned, 2);
});

test('Google Form: a changed answer is stale and an AI error shows as failed', () => {
  const stale = normalizeGoogleForm(googleResults({ gradingStatus: 'stale', grading: { status: 'stale', questions: [{ questionId: 'q-short', suggestedScore: 1 }] } })).students[0];
  assert.equal(stale.answers[2].reviewStatus, 'stale');
  const failed = normalizeGoogleForm(googleResults({ grading: { status: 'failed', questions: [{ questionId: 'q-short', error: 'AI failed' }] } })).students[0];
  assert.equal(failed.answers[2].reviewStatus, 'failed');
  assert.equal(failed.answers[2].error, 'AI failed');
  assert.equal(failed.status, 'failed');
});

test('Google Form: totals preview scales to the form max marks and waits for the objective score', () => {
  const model = normalizeGoogleForm(googleResults({ score: 2, possibleScore: 2 }));
  const s = model.students[0];
  const totals = previewTotals(s, new Map([[editKey(s.id, 'q-short'), { score: '2', feedback: '' }]]), model.header.maxMarks);
  assert.equal(totals.total.earned, 4);
  assert.equal(totals.total.possible, 4);
  assert.equal(totals.scaled.score, 10);
  const missing = normalizeGoogleForm(googleResults({ score: null })).students[0];
  assert.equal(previewTotals(missing, new Map(), 10).total.earned, null);
  assert.equal(canApproveStudent(missing, new Map([[editKey(missing.id, 'q-short'), { score: '1', feedback: '' }]])), false);
});
