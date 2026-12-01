import assert from "node:assert/strict";
import test from "node:test";

import Class from "../models/Class.js";
import Subject from "../models/Subject.js";
import Standard from "../models/Standard.js";
import AssignmentType from "../models/AssignmentType.js";
import GradebookConfig from "../models/GradebookConfig.js";
import StandardAssignment from "../models/StandardAssignment.js";
import StandardQuestionPool from "../models/StandardQuestionPool.js";
import {
  InAppQuizError,
  materializeInAppQuiz,
  resolveInAppQuizResultsVisibility,
  sanitizeInAppQuizQuestions,
} from "../services/inAppQuizService.js";

const assignment = {
  _id: "507f1f77bcf86cd799439011",
  class: "507f1f77bcf86cd799439021",
  subject: "507f1f77bcf86cd799439031",
  teacher: "507f1f77bcf86cd799439041",
  academicYear: "2026-2027",
  title: "Unit 3 quiz",
  instructions: "Answer every question.",
  dueDate: new Date("2026-11-20T10:00:00Z"),
  scope: "whole_class",
  studentIds: [],
  metadata: {
    inAppQuiz: {
      questions: [
        {
          questionText: "Which word is a noun?",
          questionType: "multiple_choice",
          options: [{ text: "run" }, { text: "happy" }, { text: "table" }],
          correctAnswer: "C",
        },
        {
          questionText: "The sky is blue.",
          questionType: "true_false",
          correctAnswer: "true",
        },
      ],
      gradebookCategory: "quiz",
      resultsVisibility: "manual_release",
    },
  },
};

const mockClass = (t) =>
  t.mock.method(Class, "findOne", () => ({
    lean: async () => ({ _id: assignment.class, grade: "5" }),
  }));

const mockSubject = (t) =>
  t.mock.method(Subject, "findById", () => ({
    select: () => ({ lean: async () => ({ name: "English", code: "ENG" }) }),
  }));

const mockStandard = (t, standardDoc = { _id: "std-general" }) =>
  t.mock.method(Standard, "findOne", () => ({
    sort: async () => standardDoc,
  }));

const mockGradebookCategories = (t, categories = null) =>
  t.mock.method(GradebookConfig, "findOne", () => ({
    lean: async () => (categories ? { categories } : null),
  }));

test("results visibility defaults to manual release and keeps known values", () => {
  assert.equal(resolveInAppQuizResultsVisibility(undefined), "manual_release");
  assert.equal(resolveInAppQuizResultsVisibility("nonsense"), "manual_release");
  assert.equal(resolveInAppQuizResultsVisibility("immediate"), "immediate");
  assert.equal(resolveInAppQuizResultsVisibility(" MANUAL_RELEASE "), "manual_release");
});

test("the question set accepts two to four choice options", () => {
  const twoOptions = sanitizeInAppQuizQuestions([
    {
      questionText: "Pick a vowel.",
      questionType: "multiple_choice",
      options: [{ text: "a" }, { text: "b" }],
      correctAnswer: "A",
    },
  ]);
  assert.equal(twoOptions.error, null);
  assert.deepEqual(twoOptions.questions[0].options.map((option) => option.label), ["A", "B"]);

  const fourOptions = sanitizeInAppQuizQuestions([
    {
      questionText: "Pick the verb.",
      questionType: "multiple_choice",
      options: [{ text: "day" }, { text: "jump" }, { text: "tree" }, { text: "sky" }],
      correctAnswer: "B",
    },
  ]);
  assert.equal(fourOptions.error, null);
  assert.equal(fourOptions.questions[0].options.length, 4);
});

test("the question set rejects fewer than two options and duplicate options", () => {
  const oneOption = sanitizeInAppQuizQuestions([
    {
      questionText: "Only one option.",
      questionType: "multiple_choice",
      options: [{ text: "a" }],
      correctAnswer: "A",
    },
  ]);
  assert.match(oneOption.error, /at least two options/i);

  const duplicateOptions = sanitizeInAppQuizQuestions([
    {
      questionText: "Repeated options.",
      questionType: "multiple_choice",
      options: [{ text: "a" }, { text: "a" }],
      correctAnswer: "A",
    },
  ]);
  assert.match(duplicateOptions.error, /must be distinct/i);
});

test("true/false and short-answer questions normalise to gradeable answers", () => {
  const result = sanitizeInAppQuizQuestions([
    { questionText: "Water freezes when cold.", questionType: "true_false", correctAnswer: "True" },
    { questionText: "Name the capital of France.", questionType: "short_answer", correctAnswer: "Paris" },
  ]);
  assert.equal(result.error, null);
  assert.equal(result.questions.length, 2);
  assert.equal(result.questions[0].correctAnswer, "True");
  assert.equal(result.questions[1].gradingMode, "normalized_match");
  assert.deepEqual(result.questions[1].acceptableAnswers, ["Paris"]);
});

test("rubric short answers preserve the model answer and rubric", () => {
  const result = sanitizeInAppQuizQuestions([{
    questionType: "short_answer",
    questionText: "Why do gases spread?",
    gradingMode: "rubric",
    modelAnswer: "Particles move quickly.",
    rubric: "One point for explaining movement.",
  }]);
  assert.equal(result.error, null);
  assert.equal(result.questions[0].gradingMode, "rubric");
  assert.equal(result.questions[0].modelAnswer, "Particles move quickly.");
  assert.equal(result.questions[0].rubric, "One point for explaining movement.");
  assert.deepEqual(result.questions[0].acceptableAnswers, []);
});

test("rubric short answers reject missing reference fields", () => {
  assert.match(sanitizeInAppQuizQuestions([{
    questionType: "short_answer",
    questionText: "Why?",
    gradingMode: "rubric",
    rubric: "One point.",
  }]).error, /model answer is required/);
  assert.match(sanitizeInAppQuizQuestions([{
    questionType: "short_answer",
    questionText: "Why?",
    gradingMode: "rubric",
    modelAnswer: "They move.",
  }]).error, /rubric is required/);
});

test("an already-linked quiz is returned without creating a second one", async (t) => {
  t.mock.method(Class, "findOne", () => {
    throw new Error("materialize must not touch the database for a linked quiz");
  });

  const linked = {
    ...assignment,
    metadata: {
      inAppQuiz: {
        standardAssignmentId: "quiz-existing",
        questionCount: 5,
        gradebookCategory: "homework",
        resultsVisibility: "immediate",
      },
    },
  };

  const result = await materializeInAppQuiz({ assignment: linked, schoolId: "school-1", actorUserId: "teacher-1" });
  assert.equal(result.standardAssignmentId, "quiz-existing");
  assert.equal(result.questionCount, 5);
  assert.equal(result.gradebookCategory, "homework");
  assert.equal(result.resultsVisibility, "immediate");
});

test("an empty question set cannot be published", async () => {
  await assert.rejects(
    () =>
      materializeInAppQuiz({
        assignment: { ...assignment, metadata: { inAppQuiz: { questions: [] } } },
        schoolId: "school-1",
        actorUserId: "teacher-1",
      }),
    (error) => error instanceof InAppQuizError && error.status === 400,
  );
});

test("an unknown gradebook category is rejected instead of guessed", async (t) => {
  mockClass(t);
  mockSubject(t);
  mockGradebookCategories(t, [{ key: "classwork", isActive: true }]);

  const unknownCategory = {
    ...assignment,
    metadata: { inAppQuiz: { ...assignment.metadata.inAppQuiz, gradebookCategory: "homework" } },
  };

  await assert.rejects(
    () => materializeInAppQuiz({ assignment: unknownCategory, schoolId: "school-1", actorUserId: "teacher-1" }),
    (error) => error instanceof InAppQuizError && /gradebook categories/i.test(error.message),
  );
});

test("a valid set publishes one linked quiz and reports its totals", async (t) => {
  mockClass(t);
  mockSubject(t);
  mockStandard(t);
  mockGradebookCategories(t);

  const created = {
    _id: "quiz-new",
    standard: "std-general",
    class: assignment.class,
    subject: assignment.subject,
    questionWorkflow: { status: "published" },
    save: async () => created,
  };
  t.mock.method(StandardAssignment, "create", async () => created);
  t.mock.method(StandardQuestionPool, "findOneAndUpdate", async () => ({ _id: "pool-new" }));

  const result = await materializeInAppQuiz({ assignment, schoolId: "school-1", actorUserId: "teacher-1" });

  assert.equal(result.standardAssignmentId, "quiz-new");
  assert.equal(result.questionCount, 2);
  assert.equal(result.maxMarks, 2);
  assert.equal(result.gradebookCategory, "quiz");
  assert.equal(result.resultsVisibility, "manual_release");
});

test("a draft without a stored category falls back to the assignment type's category", async (t) => {
  mockClass(t);
  mockSubject(t);
  mockStandard(t);
  mockGradebookCategories(t, [
    { key: "classwork", isActive: true },
    { key: "quiz", isActive: true },
  ]);
  t.mock.method(AssignmentType, "findOne", () => ({
    select: () => ({ lean: async () => ({ gradebookCategory: "quiz" }) }),
  }));

  const created = {
    _id: "quiz-typed",
    standard: "std-general",
    class: assignment.class,
    subject: assignment.subject,
    questionWorkflow: { status: "published" },
    save: async () => created,
  };
  t.mock.method(StandardAssignment, "create", async () => created);
  t.mock.method(StandardQuestionPool, "findOneAndUpdate", async () => ({ _id: "pool-typed" }));

  const typeOnly = {
    ...assignment,
    assignmentType: "507f1f77bcf86cd799439051",
    assignmentTypeKey: "quiz",
    metadata: { inAppQuiz: { ...assignment.metadata.inAppQuiz, gradebookCategory: "" } },
  };

  const result = await materializeInAppQuiz({ assignment: typeOnly, schoolId: "school-1", actorUserId: "teacher-1" });

  assert.equal(result.gradebookCategory, "quiz");
});

test("an inactive mapped category is rejected instead of silently replaced", async (t) => {
  mockClass(t);
  mockSubject(t);
  mockStandard(t);
  mockGradebookCategories(t, [{ key: "classwork", isActive: true }]);
  t.mock.method(AssignmentType, "findOne", () => ({
    select: () => ({ lean: async () => ({ gradebookCategory: "quiz" }) }),
  }));

  const typeOnly = {
    ...assignment,
    assignmentTypeKey: "quiz",
    metadata: { inAppQuiz: { ...assignment.metadata.inAppQuiz, gradebookCategory: "" } },
  };

  await assert.rejects(
    () => materializeInAppQuiz({ assignment: typeOnly, schoolId: "school-1", actorUserId: "teacher-1" }),
    (error) => error instanceof InAppQuizError && /gradebook categories/i.test(error.message),
  );
});
