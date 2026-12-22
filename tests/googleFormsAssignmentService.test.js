import assert from "node:assert/strict";
import test from "node:test";
import process from "node:process";
import { google } from "googleapis";
import Grade from "../models/Grade.js";
import GoogleFormSubmission from "../models/GoogleFormSubmission.js";
import GoogleFormGrading from "../models/GoogleFormGrading.js";
import GoogleFormQuestionStandard from "../models/GoogleFormQuestionStandard.js";
import Student from "../models/Student.js";
import Standard from "../models/Standard.js";
import Class from "../models/Class.js";
import googleFormsOAuthService from "../services/googleFormsOAuthService.js";
import { gradeTypeCategoryFromAssignmentKey } from "../utils/assignmentGradeCategory.js";
import { stubNoGradebookSetup } from "./fixtures/yearStubs.js";

test("assignment categories distinguish classwork from quizzes", () => {
  assert.deepEqual(gradeTypeCategoryFromAssignmentKey("classwork"), {
    gradeType: "classwork",
    category: "classwork",
  });
  assert.deepEqual(gradeTypeCategoryFromAssignmentKey("quiz"), {
    gradeType: "quiz",
    category: "quiz",
  });
  assert.deepEqual(gradeTypeCategoryFromAssignmentKey("test"), {
    gradeType: "monthly_test",
    category: "test",
  });
  assert.deepEqual(gradeTypeCategoryFromAssignmentKey("google_form"), {
    gradeType: "quiz",
    category: "quiz",
  });
  assert.deepEqual(gradeTypeCategoryFromAssignmentKey("custom"), {
    gradeType: "other",
    category: "other",
  });
});

const {
  syncGoogleQuizResponses,
  validateGoogleFormQuestions,
  createGoogleQuiz,
  DEFAULT_SHORT_ANSWER_POINTS,
  MAX_MODEL_ANSWER_CHARS,
  MAX_RUBRIC_CHARS,
} = await import("../services/googleFormsAssignmentService.js");

test("sync writes the selected assignment category for new and existing grades", async (t) => {
  const originalEnabled = process.env.GOOGLE_FORMS_ENABLED;
  const originalSchools = process.env.GOOGLE_FORMS_SCHOOL_IDS;
  process.env.GOOGLE_FORMS_ENABLED = "true";
  delete process.env.GOOGLE_FORMS_SCHOOL_IDS;
  t.after(() => {
    if (originalEnabled === undefined) delete process.env.GOOGLE_FORMS_ENABLED;
    else process.env.GOOGLE_FORMS_ENABLED = originalEnabled;
    if (originalSchools === undefined)
      delete process.env.GOOGLE_FORMS_SCHOOL_IDS;
    else process.env.GOOGLE_FORMS_SCHOOL_IDS = originalSchools;
  });
  t.mock.method(googleFormsOAuthService, "getAuthorizedClient", async () => ({
    auth: {},
  }));
  t.mock.method(google, "forms", () => ({
    forms: {
      get: async () => ({
        data: { settings: { emailCollectionType: "VERIFIED" } },
      }),
      responses: {
        list: async () => ({
          data: {
            responses: [
              {
                respondentEmail: "student@example.com",
                responseId: "response-1",
                lastSubmittedTime: "2026-11-05T12:00:00Z",
                totalScore: 5,
              },
            ],
          },
        }),
      },
    },
  }));
  t.mock.method(Student, "find", () => ({
    populate: () => ({
      select: async () => [{ _id: "student-1", email: "student@example.com" }],
    }),
  }));
  t.mock.method(GoogleFormSubmission, "findOne", () => ({
    select: () => ({ lean: async () => null }),
  }));
  t.mock.method(GoogleFormSubmission, "findOneAndUpdate", async () => ({}));
  t.mock.method(GoogleFormGrading, "findOne", () => ({
    select: () => ({ lean: async () => null }),
  }));
  t.mock.method(Grade, "findOne", () => ({
    select: () => ({ lean: async () => null }),
  }));
  const gradeWrites = [];
  stubNoGradebookSetup(t);
  t.mock.method(Grade, "findOneAndUpdate", async (filter, update, options) => {
    gradeWrites.push({ filter, update, options });
  });
  const assignment = {
    _id: "assignment-1",
    assignmentTypeKey: "classwork",
    title: "From colonies to new nation",
    maxMarks: 10,
    class: "class-1",
    subject: "subject-1",
    teacher: "teacher-1",
    academicYear: "year-1",
    metadata: {
      googleForm: { formId: "form-1", objectivePoints: 10, questions: [] },
    },
  };

  await syncGoogleQuizResponses({
    assignment,
    actorId: "teacher-1",
    schoolId: "school-1",
  });
  assignment.assignmentTypeKey = "quiz";
  await syncGoogleQuizResponses({
    assignment,
    actorId: "teacher-1",
    schoolId: "school-1",
  });

  assert.equal(gradeWrites[0].update.$set.category, "classwork");
  assert.equal(gradeWrites[0].update.$set.gradeType, "classwork");
  assert.equal(gradeWrites[0].update.$set.marks, 5);
  assert.equal(gradeWrites[0].options.upsert, true);
  assert.equal(gradeWrites[1].update.$set.category, "quiz");
  assert.equal(gradeWrites[1].update.$set.gradeType, "quiz");
});

test("sync derives missing answer correctness from the Google form answer key", async (t) => {
  const originalEnabled = process.env.GOOGLE_FORMS_ENABLED;
  const originalSchools = process.env.GOOGLE_FORMS_SCHOOL_IDS;
  process.env.GOOGLE_FORMS_ENABLED = "true";
  delete process.env.GOOGLE_FORMS_SCHOOL_IDS;
  t.after(() => {
    if (originalEnabled === undefined) delete process.env.GOOGLE_FORMS_ENABLED;
    else process.env.GOOGLE_FORMS_ENABLED = originalEnabled;
    if (originalSchools === undefined) delete process.env.GOOGLE_FORMS_SCHOOL_IDS;
    else process.env.GOOGLE_FORMS_SCHOOL_IDS = originalSchools;
  });
  t.mock.method(googleFormsOAuthService, "getAuthorizedClient", async () => ({ auth: {} }));
  t.mock.method(google, "forms", () => ({
    forms: {
      get: async () => ({
        data: {
          settings: { emailCollectionType: "VERIFIED" },
          items: [
            {
              questionItem: {
                question: {
                  questionId: "q1",
                  grading: { pointValue: 1, correctAnswers: { answers: [{ value: "were" }] } },
                },
              },
            },
            {
              questionItem: {
                question: {
                  questionId: "q2",
                  grading: { pointValue: 1, correctAnswers: { answers: [{ value: "True" }] } },
                },
              },
            },
          ],
        },
      }),
      responses: {
        list: async () => ({
          data: {
            responses: [{
              respondentEmail: "student@example.com",
              responseId: "response-1",
              lastSubmittedTime: "2026-12-01T12:00:00Z",
              totalScore: 1,
              answers: {
                q1: { textAnswers: { answers: [{ value: "were" }] } },
                q2: { textAnswers: { answers: [{ value: "False" }] } },
              },
            }],
          },
        }),
      },
    },
  }));
  t.mock.method(Student, "find", () => ({
    populate: () => ({ select: async () => [{ _id: "student-1", email: "student@example.com" }] }),
  }));
  t.mock.method(GoogleFormSubmission, "findOne", () => ({
    select: () => ({ lean: async () => null }),
  }));
  const submissionWrites = [];
  t.mock.method(GoogleFormSubmission, "findOneAndUpdate", async (filter, update) => {
    submissionWrites.push(update.$set);
  });
  t.mock.method(GoogleFormGrading, "findOne", () => ({
    select: () => ({ lean: async () => null }),
  }));
  t.mock.method(Grade, "findOne", () => ({
    select: () => ({ lean: async () => null }),
  }));
  stubNoGradebookSetup(t);
  t.mock.method(Grade, "findOneAndUpdate", async () => ({}));

  await syncGoogleQuizResponses({
    assignment: {
      _id: "assignment-1",
      assignmentTypeKey: "google_form",
      title: "Grammar quiz",
      maxMarks: 10,
      class: "class-1",
      subject: "subject-1",
      teacher: "teacher-1",
      academicYear: "year-1",
      metadata: {
        googleForm: {
          formId: "form-1",
          objectivePoints: 2,
          questions: [
            { questionId: "q1", type: "multiple_choice", points: 1 },
            { questionId: "q2", type: "true_false", points: 1 },
          ],
        },
      },
    },
    actorId: "teacher-1",
    schoolId: "school-1",
  });

  assert.deepEqual(submissionWrites[0].answers.map((answer) => answer.correct), [true, false]);
});

test("normalizes supported quiz questions and trims their content", () => {
  const questions = validateGoogleFormQuestions([
    {
      type: "multiple_choice",
      title: "  Choose a color  ",
      options: [" Red ", "Blue", "Blue"],
      correctAnswer: " Red ",
      points: 2,
    },
    {
      type: "true_false",
      title: "The sky is blue.",
      correctAnswer: "True",
      points: 1,
    },
    {
      type: "short_answer",
      title: "Explain your answer.",
      points: 2,
      modelAnswer: "  Because particles move.  ",
      rubric: " Award 1 point for mentioning movement. ",
    },
  ]);

  assert.deepEqual(questions, [
    {
      type: "multiple_choice",
      title: "Choose a color",
      options: ["Red", "Blue"],
      correctAnswer: "Red",
      points: 2,
      standard: "",
    },
    {
      type: "true_false",
      title: "The sky is blue.",
      options: ["True", "False"],
      correctAnswer: "True",
      points: 1,
      standard: "",
    },
    {
      type: "short_answer",
      title: "Explain your answer.",
      points: 2,
      modelAnswer: "Because particles move.",
      rubric: "Award 1 point for mentioning movement.",
      standard: "",
    },
  ]);
});

test("rejects missing questions and unsupported question types", () => {
  assert.throws(() => validateGoogleFormQuestions([]), /between 1 and 100/);
  assert.throws(
    () =>
      validateGoogleFormQuestions([
        {
          type: "paragraph",
          title: "Explain",
          points: 0,
        },
      ]),
    /supported type/,
  );
});

test("rejects invalid objective options, answer keys, and point values", () => {
  assert.throws(
    () =>
      validateGoogleFormQuestions([
        {
          type: "multiple_choice",
          title: "Choose one",
          options: ["Only one"],
          correctAnswer: "Only one",
          points: 1,
        },
      ]),
    /2 to 20 answer options/,
  );

  assert.throws(
    () =>
      validateGoogleFormQuestions([
        {
          type: "true_false",
          title: "True or false",
          correctAnswer: "Maybe",
          points: 1,
        },
      ]),
    /identify one of its answer options/,
  );

  assert.throws(
    () =>
      validateGoogleFormQuestions([
        {
          type: "multiple_choice",
          title: "Choose one",
          options: ["One", "Two"],
          correctAnswer: "One",
          points: 1.5,
        },
      ]),
    /at least 1 point/,
  );
});

test("short answers default to 1 point and accept any positive whole value", () => {
  const [question] = validateGoogleFormQuestions([
    {
      type: "short_answer",
      title: "Explain.",
      modelAnswer: "An answer.",
    },
  ]);
  assert.equal(question.points, DEFAULT_SHORT_ANSWER_POINTS);
  assert.equal(DEFAULT_SHORT_ANSWER_POINTS, 1);

  for (const points of [0, -1, 1.5, 1001, "many"]) {
    assert.throws(
      () =>
        validateGoogleFormQuestions([
          {
            type: "short_answer",
            title: "Explain.",
            modelAnswer: "An answer.",
            points,
          },
        ]),
      /between 1 and 1000 points/,
    );
  }
});

test("publishing requires a teacher-supplied model answer or rubric; drafts may wait", () => {
  const bare = [{ type: "short_answer", title: "Explain.", points: 1 }];
  assert.throws(
    () => validateGoogleFormQuestions(bare),
    /model answer or grading rubric before the quiz can be published/,
  );
  assert.deepEqual(
    validateGoogleFormQuestions(bare, { requireRubric: false }),
    [
      {
        type: "short_answer",
        title: "Explain.",
        points: 1,
        modelAnswer: "",
        rubric: "",
        standard: "",
      },
    ],
  );

  assert.equal(
    validateGoogleFormQuestions([{ ...bare[0], modelAnswer: "An answer." }])
      .length,
    1,
  );
  assert.equal(
    validateGoogleFormQuestions([
      { ...bare[0], rubric: "1 point per concept." },
    ]).length,
    1,
  );
  assert.throws(
    () =>
      validateGoogleFormQuestions([
        { ...bare[0], modelAnswer: "   ", rubric: "  " },
      ]),
    /model answer or grading rubric/,
  );
});

test("short-answer references are capped and a pure short-answer quiz is valid", () => {
  assert.throws(
    () =>
      validateGoogleFormQuestions([
        {
          type: "short_answer",
          title: "Explain.",
          modelAnswer: "x".repeat(MAX_MODEL_ANSWER_CHARS + 1),
        },
      ]),
    /model answer must be at most/,
  );
  assert.throws(
    () =>
      validateGoogleFormQuestions([
        {
          type: "short_answer",
          title: "Explain.",
          rubric: "x".repeat(MAX_RUBRIC_CHARS + 1),
        },
      ]),
    /rubric must be at most/,
  );

  const pureShortAnswer = validateGoogleFormQuestions([
    { type: "short_answer", title: "First.", modelAnswer: "One." },
    {
      type: "short_answer",
      title: "Second.",
      rubric: "Award partial credit per concept.",
    },
  ]);
  assert.equal(pureShortAnswer.length, 2);
  assert.ok(pureShortAnswer.every((question) => question.points >= 1));
});

test("each question carries its optional standard through validation", () => {
  const [question] = validateGoogleFormQuestions([
    {
      type: "multiple_choice",
      title: "Pick one",
      options: ["A", "B"],
      correctAnswer: "A",
      points: 1,
      standard: "  5.NBT.1  ",
    },
  ]);
  assert.equal(question.standard, "5.NBT.1");
});

const enableForms = (t) => {
  const originalEnabled = process.env.GOOGLE_FORMS_ENABLED;
  const originalSchools = process.env.GOOGLE_FORMS_SCHOOL_IDS;
  process.env.GOOGLE_FORMS_ENABLED = "true";
  delete process.env.GOOGLE_FORMS_SCHOOL_IDS;
  t.after(() => {
    if (originalEnabled === undefined) delete process.env.GOOGLE_FORMS_ENABLED;
    else process.env.GOOGLE_FORMS_ENABLED = originalEnabled;
    if (originalSchools === undefined) delete process.env.GOOGLE_FORMS_SCHOOL_IDS;
    else process.env.GOOGLE_FORMS_SCHOOL_IDS = originalSchools;
  });
};

const mockStandardFind = (t, { ids = [], byCode = [] }) => {
  t.mock.method(Standard, "find", (filter) => {
    const docs = filter?._id?.$in ? ids : byCode;
    return { select: () => ({ lean: async () => docs }) };
  });
};

const mockFormCreation = (t, { questionCount }) => {
  const batches = [];
  t.mock.method(googleFormsOAuthService, "getAuthorizedClient", async () => ({
    auth: {},
    user: { _id: "owner-1" },
  }));
  t.mock.method(google, "forms", () => ({
    forms: {
      create: async () => ({
        data: {
          formId: "form-1",
          responderUri: "https://docs.google.com/forms/d/form-1/viewform",
        },
      }),
      batchUpdate: async (request) => {
        batches.push(request.requestBody.requests);
        return { data: {} };
      },
      get: async () => ({
        data: {
          items: Array.from({ length: questionCount }, (_, index) => ({
            itemId: `item-${index}`,
            title: `Question ${index + 1}`,
            questionItem: { question: { questionId: `q-${index}` } },
          })),
        },
      }),
    },
  }));
  t.mock.method(Class, "findOne", () => ({
    select: () => ({ lean: async () => ({ grade: 5 }) }),
  }));
  return batches;
};

test("publishing a Google Form resolves per-question standards and writes tag rows", async (t) => {
  enableForms(t);
  const idA = "64b7f0c2a1b2c3d4e5f6a7b8";
  const batches = mockFormCreation(t, { questionCount: 2 });
  mockStandardFind(t, { ids: [{ _id: idA }], byCode: [{ _id: "std-b", code: "MATH.5.1" }] });
  const writes = [];
  t.mock.method(GoogleFormQuestionStandard, "bulkWrite", async (operations) => {
    writes.push(...operations);
    return { ok: 1 };
  });
  const assignment = {
    _id: "assignment-1",
    title: "Unit quiz",
    class: "class-1",
    subject: "subject-1",
  };

  const result = await createGoogleQuiz({
    assignment,
    actorId: "teacher-1",
    schoolId: "school-1",
    questions: [
      {
        type: "multiple_choice",
        title: "Pick one",
        options: ["A", "B"],
        correctAnswer: "A",
        points: 1,
        standard: idA,
      },
      {
        type: "true_false",
        title: "True or false",
        correctAnswer: "True",
        points: 1,
        standard: "math.5.1",
      },
    ],
  });

  assert.equal(result.formId, "form-1");
  // The standard never reaches Google: the item-creation request has no tag.
  assert.equal(JSON.stringify(batches[0]).includes("standard"), false);
  // Stored question metadata never carries a standard either.
  assert.ok(result.questions.every((question) => !("standard" in question)));

  assert.equal(writes.length, 2);
  const byQuestion = new Map(writes.map((op) => [op.updateOne.filter.questionId, op.updateOne]));
  assert.equal(byQuestion.get("q-0").update.$set.standard, idA);
  assert.equal(byQuestion.get("q-1").update.$set.standard, "std-b");
  for (const op of writes) {
    assert.equal(op.updateOne.upsert, true);
    assert.equal(op.updateOne.filter.school, "school-1");
    assert.equal(op.updateOne.filter.assignment, "assignment-1");
    assert.equal(op.updateOne.update.$set.taggedBy, "teacher-1");
  }
});

test("an unknown per-question standard rejects publishing before the form is created", async (t) => {
  enableForms(t);
  let created = false;
  t.mock.method(googleFormsOAuthService, "getAuthorizedClient", async () => ({
    auth: {},
    user: { _id: "owner-1" },
  }));
  t.mock.method(google, "forms", () => ({
    forms: {
      create: async () => {
        created = true;
        return { data: { formId: "form-1" } };
      },
    },
  }));
  t.mock.method(Class, "findOne", () => ({
    select: () => ({ lean: async () => ({ grade: 5 }) }),
  }));
  mockStandardFind(t, { ids: [], byCode: [] });

  await assert.rejects(
    createGoogleQuiz({
      assignment: {
        _id: "assignment-1",
        title: "Unit quiz",
        class: "class-1",
        subject: "subject-1",
      },
      actorId: "teacher-1",
      schoolId: "school-1",
      questions: [
        {
          type: "multiple_choice",
          title: "Pick one",
          options: ["A", "B"],
          correctAnswer: "A",
          points: 1,
          standard: "OUTSIDE.GRADE",
        },
      ],
    }),
    (error) => error.code === "INVALID_QUIZ" && /not in this class/.test(error.message),
  );
  assert.equal(created, false);
});

const runSyncCapture = async (t, { formQuestions = [], questions = [], answers = {}, totalScore }) => {
  enableForms(t);
  t.mock.method(googleFormsOAuthService, "getAuthorizedClient", async () => ({ auth: {} }));
  t.mock.method(google, "forms", () => ({
    forms: {
      get: async () => ({
        data: {
          settings: { emailCollectionType: "VERIFIED" },
          items: formQuestions,
        },
      }),
      responses: {
        list: async () => ({
          data: {
            responses: [{
              respondentEmail: "student@example.com",
              responseId: "response-1",
              lastSubmittedTime: "2026-12-01T12:00:00Z",
              ...(totalScore === undefined ? {} : { totalScore }),
              answers,
            }],
          },
        }),
      },
    },
  }));
  t.mock.method(Student, "find", () => ({
    populate: () => ({ select: async () => [{ _id: "student-1", email: "student@example.com" }] }),
  }));
  t.mock.method(GoogleFormSubmission, "findOne", () => ({
    select: () => ({ lean: async () => null }),
  }));
  const submissionWrites = [];
  t.mock.method(GoogleFormSubmission, "findOneAndUpdate", async (filter, update) => {
    submissionWrites.push(update.$set);
  });
  t.mock.method(GoogleFormGrading, "findOne", () => ({
    select: () => ({ lean: async () => null }),
  }));
  t.mock.method(Grade, "findOne", () => ({
    select: () => ({ lean: async () => null }),
  }));
  stubNoGradebookSetup(t);
  t.mock.method(Grade, "findOneAndUpdate", async () => ({}));

  await syncGoogleQuizResponses({
    assignment: {
      _id: "assignment-1",
      assignmentTypeKey: "google_form",
      title: "Grammar quiz",
      maxMarks: 10,
      class: "class-1",
      subject: "subject-1",
      teacher: "teacher-1",
      academicYear: "year-1",
      metadata: {
        googleForm: {
          formId: "form-1",
          objectivePoints: questions.reduce((sum, question) => sum + (question.type === "short_answer" ? 0 : question.points), 0),
          questions,
        },
      },
    },
    actorId: "teacher-1",
    schoolId: "school-1",
  });

  return submissionWrites;
};

test("a wrong objective answer with no Google score is stored as zero", async (t) => {
  const writes = await runSyncCapture(t, {
    formQuestions: [{
      questionItem: {
        question: {
          questionId: "q1",
          grading: { pointValue: 1, correctAnswers: { answers: [{ value: "A" }] } },
        },
      },
    }],
    questions: [{ questionId: "q1", type: "multiple_choice", points: 1 }],
    answers: { q1: { textAnswers: { answers: [{ value: "B" }] } } },
  });

  assert.equal(writes[0].answers[0].score, 0);
  assert.equal(writes[0].answers[0].correct, false);
});

test("a correct objective answer with no Google score is stored as full points", async (t) => {
  const writes = await runSyncCapture(t, {
    formQuestions: [{
      questionItem: {
        question: {
          questionId: "q1",
          grading: { pointValue: 2, correctAnswers: { answers: [{ value: "A" }] } },
        },
      },
    }],
    questions: [{ questionId: "q1", type: "multiple_choice", points: 2 }],
    answers: { q1: { textAnswers: { answers: [{ value: "A" }] } } },
  });

  assert.equal(writes[0].answers[0].score, 2);
  assert.equal(writes[0].answers[0].correct, true);
});

test("a short answer with no Google score stays ungraded", async (t) => {
  const writes = await runSyncCapture(t, {
    formQuestions: [{
      questionItem: { question: { questionId: "q1" } },
    }],
    questions: [{ questionId: "q1", type: "short_answer", points: 2 }],
    answers: { q1: { textAnswers: { answers: [{ value: "Because particles move." }] } } },
  });

  assert.equal(writes[0].answers[0].score, null);
  assert.equal(writes[0].answers[0].correct, null);
});

test("an objective answer with no answer key and no Google grade stays ungraded", async (t) => {
  const writes = await runSyncCapture(t, {
    formQuestions: [{
      questionItem: { question: { questionId: "q1" } },
    }],
    questions: [{ questionId: "q1", type: "multiple_choice", points: 1 }],
    answers: { q1: { textAnswers: { answers: [{ value: "A" }] } } },
  });

  assert.equal(writes[0].answers[0].score, null);
  assert.equal(writes[0].answers[0].correct, null);
});
