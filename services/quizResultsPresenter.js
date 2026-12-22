import { attemptEarnedScore, attemptVerdict } from "./assessment/attemptScore.js";

const idOf = (value) => String(value?._id || value?.id || value || "");

const mapFor = (value) => {
  if (value instanceof Map) return value;
  return new Map(
    Object.entries(value || {}).map(([key, entry]) => [key, entry]),
  );
};

const numberOrNull = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

const answerText = (value) => {
  if (value === null || value === undefined) return "";
  if (Array.isArray(value)) return value.map(answerText).filter(Boolean).join(", ");
  if (typeof value === "object") return JSON.stringify(value);
  return String(value).trim();
};

const normalizedAnswers = (value) => {
  const values = Array.isArray(value) ? value : [value];
  return values
    .map(answerText)
    .filter(Boolean)
    .map((entry) => entry.trim().toLowerCase());
};

const sameAnswerSet = (left, right) => {
  const leftSet = new Set(normalizedAnswers(left));
  const rightSet = new Set(normalizedAnswers(right));
  return leftSet.size === rightSet.size
    && [...leftSet].every((entry) => rightSet.has(entry));
};

const resultFromCorrect = (correct) => (
  correct === true ? "correct" : correct === false ? "wrong" : "pending"
);

const googleAnswerResult = ({ answer, question, gradingQuestion }) => {
  if (question?.type === "short_answer") {
    const maxPoints = numberOrNull(question?.points ?? gradingQuestion?.maxPoints);
    const approvedScore = numberOrNull(gradingQuestion?.approvedScore);
    if (maxPoints === null || maxPoints <= 0 || approvedScore === null) {
      return "pending";
    }
    if (approvedScore > 0 && approvedScore < maxPoints) return "partial";
    return resultFromCorrect(approvedScore >= maxPoints);
  }
  if (typeof answer?.correct === "boolean") {
    return resultFromCorrect(answer.correct);
  }
  const maxPoints = numberOrNull(question?.points ?? gradingQuestion?.maxPoints);
  const score = numberOrNull(answer?.score ?? gradingQuestion?.approvedScore);
  if (maxPoints !== null && maxPoints > 0 && score !== null) {
    return resultFromCorrect(score >= maxPoints);
  }
  const correctAnswer = question?.correctAnswer;
  if (
    correctAnswer === null
    || correctAnswer === undefined
    || answerText(correctAnswer) === ""
    || question?.type === "short_answer"
  ) {
    return "pending";
  }
  if (question?.type === "multiple_select") {
    return resultFromCorrect(sameAnswerSet(answer?.values, correctAnswer));
  }
  const expected = answerText(correctAnswer).toLowerCase();
  return resultFromCorrect(normalizedAnswers(answer?.values)[0] === expected);
};

// Same marks the gradebook uses, so a half-right typed answer reads as partly
// correct here and in the student's marked paper.
const inAppAnswerResult = (attempt) => {
  if (attempt.status === "pending_review") return "pending";
  const verdict = attemptVerdict(attempt);
  const overridden = attempt.teacherOverride?.isCorrect != null;
  if (verdict === false && !overridden && attemptEarnedScore(attempt) > 0) return "partial";
  return resultFromCorrect(verdict);
};

const buildInAppAnswers = ({ questions, attempts = [] }) => {
  const remaining = [...attempts];
  const matched = questions.map(() => null);
  questions.forEach((question, questionIndex) => {
    const attemptIndex = remaining.findIndex((attempt) => {
      const attemptQuestionId = idOf(attempt?.questionId);
      if (attemptQuestionId && attemptQuestionId === question.key) return true;
      return answerText(attempt?.questionText).toLowerCase() === answerText(question.text).toLowerCase()
        && String(attempt?.questionType || "") === String(question.type || "");
    });
    if (attemptIndex === -1) return;
    matched[questionIndex] = remaining.splice(attemptIndex, 1)[0];
  });
  matched.forEach((attempt, index) => {
    if (attempt) return;
    const fallback = remaining.shift();
    if (fallback) matched[index] = fallback;
  });
  return questions.map((question, index) => {
    const attempt = matched[index];
    if (!attempt) {
      return { questionKey: question.key, answerText: "", result: "unanswered" };
    }
    return {
      questionKey: question.key,
      answerText: answerText(attempt.studentResponse ?? attempt.studentAnswer),
      result: inAppAnswerResult(attempt),
    };
  });
};

const buildGoogleAnswers = ({ questions, row = null }) => {
  const answers = new Map(
    (Array.isArray(row?.answers) ? row.answers : []).map((answer) => [
      idOf(answer.questionId),
      answer,
    ]),
  );
  const gradingQuestions = new Map(
    (Array.isArray(row?.grading?.questions) ? row.grading.questions : []).map((entry) => [
      idOf(entry.questionId),
      entry,
    ]),
  );
  return questions.map((question) => {
    const answer = answers.get(idOf(question.key));
    if (!answer) {
      return { questionKey: question.key, answerText: "", result: "unanswered" };
    }
    return {
      questionKey: question.key,
      answerText: answerText(answer.values),
      result: googleAnswerResult({
        answer,
        question,
        gradingQuestion: gradingQuestions.get(idOf(question.key)),
      }),
    };
  });
};

const buildQuestionSummary = ({ questions, students }) => questions.map((question) => {
  const counts = { correct: 0, wrong: 0, pending: 0, unanswered: 0 };
  students.forEach((student) => {
    const answer = student.answers.find((entry) => entry.questionKey === question.key);
    const result = answer?.result || "unanswered";
    // Partly correct is not a correct answer, so it lowers the percentage.
    counts[result === "partial" ? "wrong" : result] += 1;
  });
  const marked = counts.correct + counts.wrong;
  return {
    questionKey: question.key,
    ...counts,
    percentCorrect: marked === 0 ? null : Math.round((counts.correct / marked) * 100),
  };
});

export const buildQuizResults = ({
  kind,
  students = [],
  questions = [],
  perStudentAnswers = new Map(),
  perStudentResult = new Map(),
}) => {
  const normalizedQuestions = questions.map((question, index) => ({
    key: idOf(question.questionId || question.key || `question-${index + 1}`),
    index,
    text: answerText(question.title ?? question.questionText),
    type: String(question.type || question.questionType || ""),
    points: numberOrNull(question.points ?? (kind === "in_app_quiz" ? 1 : null)),
    correctAnswer: question.correctAnswer,
  }));
  const answersByStudent = mapFor(perStudentAnswers);
  const resultByStudent = mapFor(perStudentResult);
  const rows = students.map((student) => {
    const studentId = idOf(student._id || student.id);
    const result = resultByStudent.get(studentId) || null;
    const sourceAnswers = answersByStudent.get(studentId) || [];
    const answers = kind === "in_app_quiz"
      ? buildInAppAnswers({ questions: normalizedQuestions, attempts: sourceAnswers })
      : !result
        ? normalizedQuestions.map((question) => ({
          questionKey: question.key,
          answerText: "",
          result: "unanswered",
        }))
        : buildGoogleAnswers({ questions: normalizedQuestions, row: result });
    const pendingReviewCount = Number(result?.metadata?.pendingReviewCount || 0);
    const needsGoogleReview = kind === "google_form" && result !== null && (
      numberOrNull(result.score) === null
      || (Number(result.shortAnswerMax || 0) > 0 && numberOrNull(result.shortAnswerScore) === null)
    );
    const status = !result
      ? "not_started"
      : pendingReviewCount > 0 || needsGoogleReview
        ? "needs_review"
        : ["not_started", "in_progress", "submitted", "released"].includes(result.status)
          ? result.status
          : "submitted";
    const score = !result
      ? null
      : kind === "google_form"
        ? numberOrNull(result.totalScore)
        : numberOrNull(result.score);
    const maxScore = !result
      ? null
      : kind === "google_form"
        ? numberOrNull(result.totalMax)
        : numberOrNull(result.maxScore);
    return {
      id: studentId,
      firstName: student.firstName || "",
      lastName: student.lastName || "",
      fullName: [student.firstName, student.lastName].filter(Boolean).join(" ").trim(),
      status,
      score,
      maxScore,
      answers,
    };
  });
  const maxScore = rows.find((row) => row.maxScore !== null)?.maxScore
    ?? normalizedQuestions.reduce((sum, question) => sum + (question.points || 0), 0);
  return {
    kind,
    maxScore,
    questions: normalizedQuestions.map(({ key, index, text, type }) => ({ key, index, text, type })),
    students: rows,
    questionSummary: buildQuestionSummary({ questions: normalizedQuestions, students: rows }),
  };
};
