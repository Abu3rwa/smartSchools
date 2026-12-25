import MasteryRecord from "../../models/MasteryRecord.js";
import PracticeAttempt from "../../models/PracticeAttempt.js";
import PracticeSession from "../../models/PracticeSession.js";
import StandardAssignment from "../../models/StandardAssignment.js";
import StandardQuestionPool from "../../models/StandardQuestionPool.js";
import StandardsGradebookEntry from "../../models/StandardsGradebookEntry.js";
import Student from "../../models/Student.js";
import { generateQuestion, submitAnswer } from "../../controllers/standardsPracticeController.js";

export const ids = {
  school: "507f1f77bcf86cd799439001",
  student: "507f1f77bcf86cd799439021",
  assignment: "507f1f77bcf86cd799439041",
  standard: "507f1f77bcf86cd799439031",
  class: "507f1f77bcf86cd799439061",
};
export const STANDARD_CODE = "ELA.5.L.1.A";

let counter = 0;
export const newId = () => `6b0000000000000000${String((counter += 1)).padStart(6, "0")}`;

const same = (value, wanted) => {
  if (wanted && typeof wanted === "object" && Array.isArray(wanted.$in)) {
    return wanted.$in.some((item) => String(item) === String(value));
  }
  return String(value) === String(wanted);
};
const matches = (doc, filter) =>
  Object.entries(filter).every(([key, wanted]) => same(doc[key], wanted));

/** A query that answers with `value`, however it is chained. */
export const query = (value) => {
  const chain = {
    then: (resolve, reject) => Promise.resolve(value).then(resolve, reject),
  };
  for (const step of ["select", "sort", "limit", "populate", "lean"]) chain[step] = () => chain;
  return chain;
};

const asDoc = (row) =>
  Object.assign(row, {
    save: async () => row,
    toObject: () => {
      const { save: _save, toObject: _toObject, ...plain } = row;
      return plain;
    },
  });

export const choiceQuestion = (questionText, extra = {}) => ({
  _id: newId(),
  instruction: "Choose the best answer.",
  questionText,
  questionType: "multiple_choice",
  options: [
    { label: "A", text: "First choice" },
    { label: "B", text: "Second choice" },
  ],
  correctAnswer: "A",
  explanation: "Because.",
  difficulty: "medium",
  gradingMode: "exact_match",
  ...extra,
});
export const fillerQuestion = () =>
  choiceQuestion(`Which option best matches the key idea in ${STANDARD_CODE}: Conjunctions?`);

/**
 * The collections behind one student's assignment, kept in memory, so a test
 * can open question after question the way a student does.
 */
export const createPracticeStore = (t, {
  questions = [],
  questionLimit = null,
  sessionType = "practice",
  sessions = [],
  attempts = [],
  title = "Conjunction practice",
} = {}) => {
  const store = {
    pool: { questions, status: "published", isActive: true },
    sessions: sessions.map(asDoc),
    attempts: attempts.map(asDoc),
    entries: [],
  };
  const assignment = {
    _id: ids.assignment,
    title,
    isActive: true,
    students: [],
    class: { _id: ids.class, academicYear: "2026/2027" },
    subject: { _id: newId(), name: "English" },
    standard: {
      _id: ids.standard,
      code: STANDARD_CODE,
      name: "Conjunctions, prepositions, interjections",
      description: "Explain the function of conjunctions in general.",
      masteryThreshold: 80,
      masteryMinQuestions: 5,
    },
    practiceConfig: { sessionType, questionLimit },
    assessmentConfig: { resultsVisibility: "immediate" },
  };
  const newest = (rows) => rows.at(-1) || null;

  t.mock.method(Student, "findOne", () =>
    query({ _id: ids.student, firstName: "Areen", currentClass: ids.class }));
  t.mock.method(StandardAssignment, "findById", () => query(assignment));
  t.mock.method(StandardQuestionPool, "findOne", () => query(store.pool));
  t.mock.method(StandardsGradebookEntry, "findOne", () => query(store.entries.at(-1) || null));
  t.mock.method(StandardsGradebookEntry, "findOneAndUpdate", async (_filter, { $set }) => {
    store.entries.push({ _id: newId(), ...$set });
    return store.entries.at(-1);
  });

  t.mock.method(PracticeSession, "find", (filter) =>
    query(store.sessions.filter((row) => matches(row, filter))));
  t.mock.method(PracticeSession, "findOne", (filter) =>
    query(newest(store.sessions.filter((row) => matches(row, filter)))));
  t.mock.method(PracticeSession, "exists", async (filter) =>
    newest(store.sessions.filter((row) => matches(row, filter))));
  t.mock.method(PracticeSession, "create", async (doc) => {
    store.sessions.push(asDoc({
      _id: newId(), status: "active", questionsAnswered: 0, correctCount: 0,
      createdAt: new Date(Date.now() + store.sessions.length), ...doc,
    }));
    return store.sessions.at(-1);
  });
  t.mock.method(PracticeSession, "findOneAndUpdate", async (filter, { $set, $inc = {} }) => {
    const row = newest(store.sessions.filter((entry) => matches(entry, filter)));
    if (!row) return null;
    for (const [field, by] of Object.entries($inc)) row[field] = (row[field] || 0) + by;
    return Object.assign(row, $set);
  });
  t.mock.method(PracticeSession, "findById", (id) =>
    query(store.sessions.find((row) => same(row._id, id)) || null));
  t.mock.method(MasteryRecord, "findOne", () => query(null));
  t.mock.method(MasteryRecord, "findOneAndUpdate", async () => null);

  t.mock.method(PracticeAttempt, "find", (filter) =>
    query(store.attempts.filter((row) => matches(row, filter))));
  t.mock.method(PracticeAttempt, "findOne", (filter) =>
    query(newest(store.attempts.filter((row) => matches(row, filter)))));
  t.mock.method(PracticeAttempt, "updateOne", async (filter, { $set }) => {
    Object.assign(newest(store.attempts.filter((row) => matches(row, filter))) || {}, $set);
  });
  // A loaded attempt is a copy, and saving it obeys the "still pending" guard.
  t.mock.method(PracticeAttempt, "findById", (id) => {
    const row = store.attempts.find((entry) => same(entry._id, id));
    if (!row) return query(null);
    const { save: _save, toObject: _toObject, ...stored } = row;
    const loaded = asDoc({ ...stored, standard: assignment.standard, assignment });
    loaded.save = async () => {
      if (loaded.$where && !matches(row, loaded.$where)) {
        throw Object.assign(new Error("No document found"), { name: "DocumentNotFoundError" });
      }
      const { save, toObject, $where, standard, assignment: owner, ...changes } = loaded;
      Object.assign(row, changes);
    };
    return query(loaded);
  });
  t.mock.method(PracticeAttempt, "create", async (doc) => {
    store.attempts.push(asDoc({ _id: newId(), ...doc }));
    return store.attempts.at(-1);
  });
  t.mock.method(PracticeAttempt, "calculateMastery", async () => ({
    isMastered: false, totalAttempts: 0, correctCount: 0, percentage: 0,
  }));

  const call = (handler, body) => new Promise((resolve, reject) => {
    const res = {
      statusCode: 200,
      status(code) { this.statusCode = code; return this; },
      json(reply) { resolve({ statusCode: this.statusCode, body: reply, data: reply.data }); return this; },
    };
    handler({
      body,
      schoolId: ids.school,
      academicYear: "2026/2027",
      user: { _id: newId(), role: "student" },
    }, res, reject);
  });
  const open = (body = {}) => call(generateQuestion, { assignmentId: ids.assignment, ...body });
  /** Sends an answer the way the page does. */
  const submit = (attemptId, response) => call(submitAnswer, { attemptId, answer: response });

  /** What submitting an answer leaves in the database. */
  const answer = (isCorrect = true) => {
    const attempt = store.attempts.findLast((row) => row.status === "pending");
    Object.assign(attempt, { status: "answered", isCorrect });
    const session = store.sessions.find((row) => String(row._id) === String(attempt.session));
    session.questionsAnswered += 1;
    session.correctCount += isCorrect ? 1 : 0;
    if (session.questionLimit && session.questionsAnswered >= session.questionLimit) session.status = "completed";
    return attempt;
  };

  return { store, assignment, open, submit, answer };
};

export const answeredAttempt = (question, extra = {}) => ({
  _id: newId(),
  school: ids.school,
  student: ids.student,
  assignment: ids.assignment,
  questionId: question._id,
  ...Object.fromEntries(
    ["questionText", "questionType", "options", "matchingPairs", "correctAnswer", "instruction"]
      .map((field) => [field, question[field]])),
  status: "answered",
  isCorrect: true,
  ...extra,
});
export const practiceSession = (extra = {}) => ({
  _id: newId(),
  school: ids.school,
  student: ids.student,
  assignment: ids.assignment,
  sessionType: "practice",
  status: "active",
  questionLimit: null,
  timeLimitSeconds: null,
  questionsAnswered: 0,
  correctCount: 0,
  startedAt: new Date(),
  createdAt: new Date("2026-12-01"),
  ...extra,
});
