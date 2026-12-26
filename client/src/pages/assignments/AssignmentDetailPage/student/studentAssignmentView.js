// Which page a student sees for one assignment: what kind of work it is, how
// far it is, and the one thing to do. Pure, so every state is tested without a
// browser.
import { answerState } from '../../../../components/student/answers/answerText.js';
import { questionPoints, questionVerdict } from '../../../../components/shared/QuizQuestionResults/questionResult.js';
import { dueDayEndsAt, getGoogleFormUrl } from '../utils/assignmentDetailPresentation.js';

const DAY_MS = 24 * 60 * 60 * 1000;

const numberOf = (value) => (value === null || value === undefined || value === '' ? NaN : Number(value));

const markFrom = (score, max) => {
  const [earned, whole] = [numberOf(score), numberOf(max)];
  if (!Number.isFinite(earned)) return null;
  return { score: earned, max: Number.isFinite(whole) && whole > 0 ? whole : null };
};

/** The due day as the student's calendar says it: the teacher picks a day, saved as its UTC midnight. */
const dueOf = (dueDate, now) => {
  const end = dueDayEndsAt(dueDate);
  if (end === null) return null;
  const today = new Date(now);
  const days = Math.round((end + 1 - DAY_MS - Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())) / DAY_MS);
  return { date: dueDate, end, when: days === 0 ? 'today' : days === 1 ? 'tomorrow' : 'on' };
};

const kindOf = (assignment, quizId) => {
  if (assignment.inAppQuiz && quizId) return 'quiz';
  if (assignment.googleForm) return 'form';
  if (String(assignment.assignmentType?.key || '').toLowerCase() === 'standard_assignment') return 'practice';
  return 'plain';
};

/**
 * kind:   quiz (in the app) | form (Google Form) | practice | plain (nothing to do online)
 * stage:  todo | closed | sent | marked
 * action: start | continue | open | practice, or null
 * reason: why the mark is not there yet: check | release | failed | changed
 */
export const studentAssignmentView = (assignment, now = Date.now()) => {
  const student = assignment.students?.[0] || {};
  const result = assignment.resultAvailability || {};
  const quizId = assignment.practiceAssignmentId || assignment.inAppQuiz?.standardAssignmentId || null;
  const kind = kindOf(assignment, quizId);
  const due = dueOf(assignment.dueDate, now);
  const isPast = Boolean(due && due.end < now);
  const isShut = Boolean(result.isClosed || assignment.status === 'closed');
  const canSendLate = Boolean(assignment.allowLateSubmission) && kind !== 'quiz';
  const page = {
    kind, quizId, due, isPast, canSendLate,
    stage: 'todo', action: null, url: '', reason: '', isLate: false,
    mark: null, comment: '', showsQuestions: false
  };

  const marked = (more) => ({ ...page, stage: 'marked', comment: String(student.grade?.remarks || '').trim(), ...more });
  const sent = (reason, more) => ({ ...page, stage: 'sent', reason, ...more });

  if (kind === 'quiz') {
    // Results that are shown at once are already "released" while the student still works.
    const isFinished = Boolean(result.submittedAt || result.releasedAt);
    if (result.isReleased && isFinished) {
      return marked({ mark: markFrom(result.score, result.maxScore), showsQuestions: true });
    }
    if (student.grade) return marked({ mark: markFrom(student.grade.marks, student.grade.maxMarks) });
    if (['awaiting_release', 'submitted'].includes(result.state) || (result.state === 'released' && !result.isReleased)) {
      return sent('release');
    }
    if (isShut || isPast) return { ...page, stage: 'closed' };
    const isStarted = result.state === 'in_progress' || result.isReleased;
    return { ...page, action: isStarted ? 'continue' : 'start' };
  }

  if (student.grade) {
    return marked({
      mark: markFrom(student.grade.marks, student.grade.maxMarks),
      showsQuestions: kind === 'form' && student.resultState === 'graded'
    });
  }

  if (kind === 'form') {
    const submission = student.submission || assignment.googleForm.submission || null;
    if (submission) {
      const sentAt = new Date(submission.submittedAt || NaN).getTime();
      let reason = 'check';
      if (assignment.googleFormSync?.status === 'failed') reason = 'failed';
      else if (result.state === 'changed') reason = 'changed';
      // The whole finish day is on time.
      return sent(reason, { isLate: submission.status === 'late' && !(due && sentAt <= due.end) });
    }
    if ((isShut || isPast) && !canSendLate) return { ...page, stage: 'closed' };
    const url = getGoogleFormUrl(assignment.googleForm.responderUri) || '';
    return { ...page, url, action: url ? 'open' : null };
  }

  // A practice has its own closing time, so a finish day alone does not stop it.
  if (kind === 'practice') return isShut ? { ...page, stage: 'closed' } : { ...page, action: 'practice' };
  return (isShut || isPast) && !canSendLate ? { ...page, stage: 'closed' } : page;
};

/** One marked question in the shape that the answer parts read. */
const itemOf = (question) => {
  const verdict = questionVerdict(question);
  return {
    questionType: question.questionType,
    questionText: question.questionText,
    studentAnswer: question.studentAnswer,
    correctAnswer: question.correctAnswer,
    correctAnswerDisplay: question.correctAnswerDisplay,
    explanation: question.explanation,
    feedback: question.feedback,
    status: verdict === 'review' ? 'pending_review' : 'answered',
    isCorrect: { correct: true, partial: false, incorrect: false, unanswered: false }[verdict] ?? null
  };
};

/**
 * The marked questions, mistakes first and in question order inside each part.
 * state: again | partly | none | waiting | right.
 */
export const orderedQuestions = (questions = []) => {
  const rank = { again: 0, partly: 0, none: 0, waiting: 1, right: 2 };
  return questions
    .map((question, index) => {
      const item = itemOf(question);
      const state = questionVerdict(question) === 'partial' ? 'partly' : answerState(item);
      return {
        id: String(question.id || index),
        number: index + 1,
        state,
        item,
        points: state === 'partly' ? questionPoints(question) : null,
        // Only a typed answer has words from the teacher; the other notes are written by the marking.
        comment: question.questionType === 'short_answer' && !/^Your answer is /.test(question.feedback || '')
          ? String(question.feedback || '').trim()
          : ''
      };
    })
    .sort((first, second) => rank[first.state] - rank[second.state] || first.number - second.number);
};
