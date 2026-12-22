// One model for the "Quiz responses" panel, fed by an adapter per source.
// Google Form quizzes and in-app quizzes both become: header, questions and
// students, each student holding a marked paper (their answers, in question
// order). Nothing here grades anything: it only reshapes what the server sent
// and previews totals from the teacher's unsaved edits.

export const STUDENT_STATUS = ['none', 'pending', 'suggested', 'approved', 'stale', 'failed'];
const NEEDS_REVIEW = new Set(['pending', 'suggested', 'stale', 'failed']);

const text = (value) => String(value ?? '').trim();
const lower = (value) => text(value).toLowerCase();
const round2 = (value) => Math.round(value * 100) / 100;

export const finiteOrNull = (value) => {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

const letter = (index) => String.fromCharCode(65 + (index % 26));

const studentStatusOf = (answers) => {
  const statuses = answers.filter((answer) => answer.kind === 'short').map((answer) => answer.reviewStatus);
  if (statuses.length === 0) return 'none';
  for (const status of ['failed', 'stale', 'pending', 'suggested']) {
    if (statuses.includes(status)) return status;
  }
  return 'approved';
};

/* ── In-app quiz ─────────────────────────────────────────────────────────── */

export const normalizeInAppReview = (data) => {
  const assignment = data?.assignment || {};
  const students = (Array.isArray(data?.items) ? data.items : []).map((item) => {
    const answers = (item.answers || []).map((answer) => ({
      ...answer,
      id: answer.attemptId,
      text: answer.questionText,
      expected: answer.answerKeyDisplay || '',
      suggestion: answer.suggestion || null,
      approval: answer.approval || null,
      points: Number(answer.points) || 1
    }));
    const objective = answers.filter((answer) => answer.kind === 'objective');
    return {
      id: item.id,
      studentKey: String(item.student?.id || item.id),
      name: item.student?.name || '',
      studentId: item.student?.studentId || '',
      submittedAt: item.submittedAt || null,
      late: false,
      released: item.released === true,
      status: item.status || studentStatusOf(answers),
      needsReview: item.needsReview === true,
      answers,
      base: {
        objectiveEarned: round2(objective.reduce((sum, answer) => sum + (answer.earned ?? 0), 0)),
        objectivePossible: objective.length
      },
      server: item.totals || null
    };
  });
  return {
    source: 'in_app',
    header: {
      title: assignment.title || '',
      className: assignment.className || '',
      subjectName: assignment.subjectName || '',
      questionCount: assignment.questionCount || 0,
      maxMarks: Number(assignment.maxMarks) || 0,
      resultsVisibility: assignment.resultsVisibility || 'immediate'
    },
    questions: Array.isArray(data?.questions) ? data.questions : [],
    students
  };
};

/* ── Google Form quiz ────────────────────────────────────────────────────── */

const CHOICE_TYPES = new Set(['multiple_choice', 'checkboxes', 'dropdown', 'checkbox', 'choice']);

const googleOptions = (question) => (Array.isArray(question?.options) ? question.options : [])
  .map((option, index) => (typeof option === 'string'
    ? { label: letter(index), text: text(option) }
    : { label: text(option?.label) || letter(index), text: text(option?.text ?? option?.value) }))
  .filter((option) => option.text);

const googleAnswerStatus = ({ item, entry }) => {
  if (entry?.error) return 'failed';
  if (item.gradingStatus === 'stale') return 'stale';
  const approved = finiteOrNull(entry?.approvedScore);
  if (item.gradingStatus === 'approved' && approved !== null) return 'approved';
  if (finiteOrNull(entry?.suggestedScore) !== null) return 'suggested';
  return 'pending';
};

const googleObjectiveAnswer = ({ question, answer, number }) => {
  const options = googleOptions(question);
  const picks = (answer?.values || []).map(text).filter(Boolean);
  const keys = text(question.correctAnswer).split('|').map(text).filter(Boolean);
  const matches = (option, list) => list.some((entry) => lower(entry) === lower(option.text) || lower(entry) === lower(option.label));
  const marked = options.map((option) => ({
    ...option,
    isChosen: matches(option, picks),
    isCorrect: matches(option, keys)
  }));
  const correct = answer?.correct === true ? true : (answer?.correct === false ? false : null);
  const possible = Number(question.points) || 0;
  const scored = finiteOrNull(answer?.score);
  let result = 'neutral';
  if (picks.length === 0) result = 'not_answered';
  else if (correct === true) result = 'correct';
  else if (correct === false) result = 'incorrect';
  const earned = scored !== null ? scored : (correct === null ? null : (correct ? possible : 0));
  return {
    id: question.questionId,
    questionKey: question.questionId,
    number,
    kind: 'objective',
    type: question.type,
    text: question.title,
    points: possible,
    options: marked,
    optionsMissing: marked.length === 0 && CHOICE_TYPES.has(question.type),
    studentAnswer: picks.join(', '),
    isBlank: picks.length === 0,
    expected: keys.join(', '),
    result,
    earned,
    isCorrect: correct,
    reviewStatus: null,
    suggestion: null,
    approval: null,
    error: '',
    override: null
  };
};

const googleShortAnswer = ({ question, answer, number, item, entry }) => {
  const picks = (answer?.values || []).map(text).filter(Boolean);
  const status = googleAnswerStatus({ item, entry });
  const approved = finiteOrNull(entry?.approvedScore);
  const suggested = finiteOrNull(entry?.suggestedScore);
  const hasApproval = status === 'approved' && approved !== null;
  const possible = Number(question.points) || 0;
  let result = 'waiting';
  if (picks.length === 0) result = 'not_answered';
  else if (hasApproval) result = approved >= possible ? 'correct' : (approved > 0 ? 'partial' : 'incorrect');
  return {
    id: question.questionId,
    questionKey: question.questionId,
    number,
    kind: 'short',
    type: 'short_answer',
    text: question.title,
    points: possible,
    options: [],
    optionsMissing: false,
    studentAnswer: picks.join(', '),
    isBlank: picks.length === 0,
    expected: text(question.correctAnswer),
    modelAnswer: text(question.modelAnswer),
    acceptedAnswers: [],
    rubric: text(question.rubric),
    result,
    earned: hasApproval ? approved : null,
    isCorrect: null,
    reviewStatus: status,
    suggestion: suggested === null ? null : { score: suggested, feedback: text(entry?.suggestedFeedback), source: 'ai' },
    approval: hasApproval ? { score: approved, feedback: text(entry?.approvedFeedback) } : null,
    error: text(entry?.error),
    override: null
  };
};

export const normalizeGoogleForm = (results) => {
  const assignment = results?.assignment || {};
  const questions = Array.isArray(assignment.googleForm?.questions) ? assignment.googleForm.questions : [];
  const students = (Array.isArray(results?.items) ? results.items : []).map((item) => {
    const gradingById = new Map((item.grading?.questions || []).map((entry) => [String(entry.questionId), entry]));
    const byQuestion = new Map((item.answers || []).map((answer) => [String(answer.questionId), answer]));
    const answers = questions.map((question, index) => {
      const answer = byQuestion.get(String(question.questionId)) || null;
      return question.type === 'short_answer'
        ? googleShortAnswer({ question, answer, number: index + 1, item, entry: gradingById.get(String(question.questionId)) })
        : googleObjectiveAnswer({ question, answer, number: index + 1 });
    });
    const status = studentStatusOf(answers);
    return {
      id: item.id,
      studentKey: String(item.student?.id || item.id),
      name: item.student?.name || '',
      studentId: item.student?.studentId || '',
      submittedAt: item.submittedAt || null,
      late: item.status === 'late',
      released: false,
      status,
      needsReview: NEEDS_REVIEW.has(status) || finiteOrNull(item.score) === null,
      answers,
      base: {
        objectiveEarned: finiteOrNull(item.score),
        objectivePossible: Number(item.possibleScore) || 0
      },
      server: finiteOrNull(item.totalScore) !== null && Number(item.totalMax) > 0
        ? { total: { earned: Number(item.totalScore), possible: Number(item.totalMax) }, scaled: { provisional: false } }
        : null
    };
  });
  return {
    source: 'google_form',
    header: {
      title: assignment.title || '',
      className: assignment.class?.name || '',
      subjectName: assignment.subject?.name || '',
      questionCount: questions.length,
      maxMarks: Number(assignment.maxMarks ?? 10),
      resultsVisibility: 'immediate'
    },
    questions: questions.map((question, index) => ({
      key: question.questionId,
      number: index + 1,
      kind: question.type === 'short_answer' ? 'short' : 'objective',
      type: question.type,
      text: question.title,
      points: Number(question.points) || 0,
      modelAnswer: text(question.modelAnswer),
      acceptedAnswers: [],
      rubric: text(question.rubric)
    })),
    students
  };
};

/* ── Editing and totals ──────────────────────────────────────────────────── */

export const editKey = (studentId, answerId) => `${studentId}:${answerId}`;

// What the score box starts with: the approval, else the suggestion, else (an
// old auto-marked answer) the score it already has, so one click keeps it.
export const defaultEdit = (answer) => {
  const score = answer.approval?.score ?? answer.suggestion?.score
    ?? (answer.reviewStatus === 'auto' ? answer.earned : null);
  return {
    score: score === null || score === undefined ? '' : String(score),
    feedback: answer.approval?.feedback || answer.suggestion?.feedback || ''
  };
};

export const editFor = (edits, studentId, answer) => edits.get(editKey(studentId, answer.id)) || defaultEdit(answer);

export const scoreIsValid = (answer, edit) => {
  if (!edit || edit.score === '' || edit.score === null || edit.score === undefined) return false;
  const value = Number(edit.score);
  return Number.isFinite(value) && value >= 0 && value <= answer.points;
};

export const shortAnswersOf = (student) => student.answers.filter((answer) => answer.kind === 'short');

export const canApproveStudent = (student, edits) => {
  const short = shortAnswersOf(student);
  if (short.length === 0) return false;
  if (short.some((answer) => answer.reviewStatus === 'stale')) return false;
  if (student.base.objectivePossible > 0 && student.base.objectiveEarned === null) return false;
  return short.every((answer) => scoreIsValid(answer, editFor(edits, student.id, answer)));
};

export const previewTotals = (student, edits, maxMarks) => {
  const short = shortAnswersOf(student);
  const shortPossible = short.reduce((sum, answer) => sum + answer.points, 0);
  const shortEarned = round2(short.reduce((sum, answer) => {
    const edit = editFor(edits, student.id, answer);
    if (scoreIsValid(answer, edit)) return sum + Number(edit.score);
    return sum + (answer.approval?.score ?? answer.suggestion?.score ?? 0);
  }, 0));
  const objectiveMissing = student.base.objectivePossible > 0 && student.base.objectiveEarned === null;
  const objectiveEarned = student.base.objectiveEarned ?? 0;
  const possible = student.base.objectivePossible + shortPossible;
  const total = objectiveMissing ? null : round2(objectiveEarned + shortEarned);
  const scaled = total === null || possible <= 0
    ? null
    : round2(Math.min(maxMarks, Math.max(0, (total / possible) * maxMarks)));
  return {
    objective: { earned: student.base.objectiveEarned, possible: student.base.objectivePossible },
    shortAnswer: { earned: shortEarned, possible: shortPossible },
    total: { earned: total, possible },
    scaled: { score: scaled, maxMarks }
  };
};

export const isDirty = (student, edits) => shortAnswersOf(student).some((answer) => {
  const edit = edits.get(editKey(student.id, answer.id));
  if (!edit) return false;
  const base = defaultEdit(answer);
  return edit.score !== base.score || edit.feedback !== base.feedback;
});

export const approvePayload = (model, student, edits) => shortAnswersOf(student).map((answer) => {
  const edit = editFor(edits, student.id, answer);
  const base = { score: Number(edit.score), feedback: edit.feedback };
  return model.source === 'in_app'
    ? { attemptId: answer.id, ...base }
    : { questionId: answer.id, ...base };
});

// A student whose waiting answers all hold a usable suggestion (what
// "Approve all suggested" would approve).
export const approvableSuggested = (student) => {
  const short = shortAnswersOf(student).filter((answer) => answer.result === 'waiting' || answer.reviewStatus === 'suggested');
  if (short.length === 0 || student.status === 'approved') return false;
  return shortAnswersOf(student).every((answer) => answer.reviewStatus === 'suggested' && answer.suggestion);
};

/* ── Stats, filters and the by-question view ─────────────────────────────── */

export const studentStats = (students) => {
  const needsReview = students.filter((student) => student.needsReview).length;
  const gradable = students.filter((student) => student.answers.some((answer) => answer.kind === 'short'));
  const percents = students
    .filter((student) => student.server?.total?.possible > 0 && !student.server?.scaled?.provisional)
    .map((student) => (student.server.total.earned / student.server.total.possible) * 100);
  return {
    responses: students.length,
    late: students.filter((student) => student.late).length,
    needsReview,
    suggested: students.filter(approvableSuggested).length,
    toGrade: gradable.filter((student) => ['pending', 'failed', 'stale'].includes(student.status)).length,
    average: percents.length > 0 ? Math.round(percents.reduce((a, b) => a + b, 0) / percents.length) : null
  };
};

export const filterStudents = (students, { filter = 'all', search = '' } = {}) => {
  const term = lower(search);
  return students.filter((student) => {
    if (filter === 'late' && !student.late) return false;
    if (filter === 'review' && !student.needsReview) return false;
    if (!term) return true;
    return [student.name, student.studentId].some((value) => lower(value).includes(term));
  });
};

export const filterCounts = (students) => ({
  all: students.length,
  review: students.filter((student) => student.needsReview).length,
  late: students.filter((student) => student.late).length
});

export const answersByQuestion = (model, students) => model.questions
  .filter((question) => question.kind === 'short')
  .map((question) => ({
    question,
    rows: students
      .map((student) => ({ student, answer: student.answers.find((answer) => String(answer.questionKey) === String(question.key)) }))
      .filter((row) => row.answer)
  }));

export const neighbourStudent = (students, id, step) => {
  const index = students.findIndex((student) => student.id === id);
  if (index < 0) return null;
  return students[index + step] || null;
};

export const dotTone = (answer) => {
  if (answer.result === 'correct') return 'correct';
  if (answer.result === 'incorrect') return 'incorrect';
  if (answer.result === 'partial' || answer.result === 'waiting') return 'partial';
  return 'empty';
};

export const dirtyStudentIds = (students, edits) => students.filter((student) => isDirty(student, edits)).map((student) => student.id);
