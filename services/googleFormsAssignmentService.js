import { createHash } from "node:crypto";
import { getGoogle } from "./googleApiClient.js";
import GoogleFormSubmission from "../models/GoogleFormSubmission.js";
import GoogleFormGrading from "../models/GoogleFormGrading.js";
import GoogleFormQuestionStandard from "../models/GoogleFormQuestionStandard.js";
import Class from "../models/Class.js";
import {
  questionStandardRefs,
  resolveQuestionStandards,
} from "./questionStandardResolver.js";
import { gradeTypeCategoryFromAssignmentKey } from "../utils/assignmentGradeCategory.js";
import Grade from "../models/Grade.js";
import { resolveSemesterForDate } from "./gradebookConfigService.js";
import Student from "../models/Student.js";
import googleFormsOAuthService from "./googleFormsOAuthService.js";
import { isGoogleFormsEnabledForSchool } from "../config/googleFormsConfig.js";

const toId = (value) => (value == null ? "" : String(value));
const QUESTION_TYPES = new Set([
  "multiple_choice",
  "true_false",
  "short_answer",
]);

export const DEFAULT_SHORT_ANSWER_POINTS = 1;
export const MAX_MODEL_ANSWER_CHARS = 2000;
export const MAX_RUBRIC_CHARS = 2000;

/**
 * requireRubric is false while a quiz is still a draft (editor saves, AI question
 * drafts); the publish path (createGoogleQuiz) keeps the default and refuses to
 * create a form whose short answers have no teacher-supplied grading reference.
 */
export const validateGoogleFormQuestions = (
  rawQuestions,
  { requireRubric = true } = {},
) => {
  if (
    !Array.isArray(rawQuestions) ||
    rawQuestions.length < 1 ||
    rawQuestions.length > 100
  ) {
    throw new Error(
      "A Google Form quiz must contain between 1 and 100 questions.",
    );
  }
  return rawQuestions.map((question, index) => {
    const type = String(question?.type || "")
      .trim()
      .toLowerCase();
    const title = String(question?.title || "").trim();
    if (!QUESTION_TYPES.has(type) || !title || title.length > 1000) {
      throw new Error(
        `Question ${index + 1} must have a supported type and a prompt of at most 1000 characters.`,
      );
    }
    // Optional per-question standard (id or code). It is never sent to Google;
    // createGoogleQuiz resolves it to a GoogleFormQuestionStandard row.
    const standard = String(question?.standard || "").trim();
    if (type === "short_answer") {
      const rawPoints = question?.points;
      const points =
        rawPoints === undefined || rawPoints === null || rawPoints === ""
          ? DEFAULT_SHORT_ANSWER_POINTS
          : Number(rawPoints);
      if (!Number.isInteger(points) || points < 1 || points > 1000) {
        throw new Error(
          `Question ${index + 1} must be worth between 1 and 1000 points.`,
        );
      }
      const modelAnswer = String(question?.modelAnswer || "").trim();
      const rubric = String(question?.rubric || "").trim();
      if (modelAnswer.length > MAX_MODEL_ANSWER_CHARS) {
        throw new Error(
          `Question ${index + 1} model answer must be at most ${MAX_MODEL_ANSWER_CHARS} characters.`,
        );
      }
      if (rubric.length > MAX_RUBRIC_CHARS) {
        throw new Error(
          `Question ${index + 1} rubric must be at most ${MAX_RUBRIC_CHARS} characters.`,
        );
      }
      if (requireRubric && !modelAnswer && !rubric) {
        throw new Error(
          `Question ${index + 1} needs a model answer or grading rubric before the quiz can be published.`,
        );
      }
      return { type, title, points, modelAnswer, rubric, standard };
    }
    const points = Number(question?.points);
    if (!Number.isFinite(points) || points < 0 || points > 1000) {
      throw new Error(`Question ${index + 1} has an invalid point value.`);
    }
    if (!Number.isInteger(points) || points < 1) {
      throw new Error(`Question ${index + 1} must be worth at least 1 point.`);
    }
    const options =
      type === "true_false"
        ? ["True", "False"]
        : [
            ...new Set(
              (Array.isArray(question.options) ? question.options : [])
                .map((value) => String(value || "").trim())
                .filter(Boolean),
            ),
          ];
    if (
      options.length < 2 ||
      options.length > 20 ||
      options.some((value) => value.length > 500)
    ) {
      throw new Error(
        `Question ${index + 1} must have 2 to 20 answer options (500 characters maximum each).`,
      );
    }
    const correctAnswer = String(question.correctAnswer || "").trim();
    if (!options.includes(correctAnswer)) {
      throw new Error(
        `Question ${index + 1} must identify one of its answer options as correct.`,
      );
    }
    return { type, title, points, options, correctAnswer, standard };
  });
};

const questionItemFor = (question) => ({
  title: question.title,
  questionItem: {
    question: {
      required: true,
      ...(question.type === "short_answer"
        ? { textQuestion: { paragraph: false } }
        : {
            choiceQuestion: {
              type: "RADIO",
              options: question.options.map((value) => ({ value })),
              shuffle: false,
            },
          }),
    },
  },
});

const formQuestions = (form) =>
  (form.items || [])
    .filter((item) => item.questionItem?.question?.questionId)
    .map((item) => ({
      itemId: item.itemId,
      questionId: item.questionItem.question.questionId,
      title: item.title || "",
    }));

const formAnswerGrading = (form) => new Map(
  (form.items || [])
    .filter((item) => item.questionItem?.question?.questionId)
    .map((item) => {
      const grading = item.questionItem.question.grading || {};
      return [
        item.questionItem.question.questionId,
        {
          correctAnswers: (grading.correctAnswers?.answers || [])
            .map((answer) => String(answer.value || "").trim().toLowerCase())
            .filter(Boolean),
        },
      ];
    }),
);

/**
 * Resolve the optional standard on each question to a Standard id in this
 * class's subject and grade. Returns a Map keyed by question index. A tag that
 * does not resolve throws INVALID_QUIZ, so a bad tag can never be stored.
 */
const resolveQuizQuestionStandards = async ({ questions, assignment, schoolId }) => {
  const resolved = new Map();
  const refs = questionStandardRefs(questions);
  if (refs.length === 0) return resolved;

  const classDoc = assignment.class
    ? await Class.findOne({ _id: assignment.class, school: schoolId }).select("grade").lean()
    : null;
  if (!classDoc) {
    const error = new Error("The assignment's class could not be found.");
    error.code = "INVALID_QUIZ";
    throw error;
  }

  const result = await resolveQuestionStandards({
    refs,
    schoolId,
    subjectId: assignment.subject,
    gradeLevel: classDoc.grade,
  });
  if (result.unresolved.length > 0) {
    const { index, value } = result.unresolved[0];
    const error = new Error(
      `Question ${index + 1}: the standard "${value}" is not in this class's subject and grade.`,
    );
    error.code = "INVALID_QUIZ";
    throw error;
  }
  result.resolved.forEach((standardId, index) => resolved.set(index, standardId));
  return resolved;
};

export const createGoogleQuiz = async ({
  assignment,
  actorId,
  schoolId,
  questions,
}) => {
  if (!isGoogleFormsEnabledForSchool(schoolId)) {
    const error = new Error("Google Forms is not enabled for this school.");
    error.code = "NOT_AVAILABLE";
    throw error;
  }
  let normalizedQuestions;
  try {
    normalizedQuestions = validateGoogleFormQuestions(questions);
  } catch (error) {
    error.code = "INVALID_QUIZ";
    throw error;
  }
  // Resolve any per-question standards before the form exists, so a tag that is
  // not in this class's subject and grade rejects the whole publish instead of
  // leaving a half-built form behind.
  const resolvedStandards = await resolveQuizQuestionStandards({
    questions: normalizedQuestions,
    assignment,
    schoolId,
  });
  const objectivePoints = normalizedQuestions
    .filter((question) => question.type !== "short_answer")
    .reduce((sum, question) => sum + question.points, 0);
  const { auth, user } =
    await googleFormsOAuthService.getAuthorizedClient(actorId);
  const formsApi = getGoogle().forms({ version: "v1", auth });
  const { data: created } = await formsApi.forms.create({
    requestBody: {
      info: { title: assignment.title, documentTitle: assignment.title },
    },
  });
  if (!created.formId)
    throw new Error("Google Forms did not return a form ID.");

  await formsApi.forms.batchUpdate({
    formId: created.formId,
    requestBody: {
      requests: [
        {
          updateSettings: {
            settings: {
              quizSettings: { isQuiz: true },
              emailCollectionType: "VERIFIED",
            },
            updateMask: "quizSettings.isQuiz,emailCollectionType",
          },
        },
        ...normalizedQuestions.map((question, index) => ({
          createItem: {
            item: questionItemFor(question),
            location: { index },
          },
        })),
      ],
    },
  });

  const questionMetadata = await formsApi.forms.get({ formId: created.formId });
  const questionIds = formQuestions(questionMetadata.data);
  if (
    questionIds.length !== normalizedQuestions.length ||
    questionIds.some((item) => !item.itemId)
  ) {
    throw new Error(
      "Google Forms did not create all quiz questions correctly.",
    );
  }
  const correctAnswerRequests = [];
  questionIds.forEach((item, index) => {
    const question = normalizedQuestions[index];
    if (question.type === "short_answer") return;
    correctAnswerRequests.push({
      updateItem: {
        item: {
          itemId: item.itemId,
          questionItem: {
            question: {
              questionId: item.questionId,
              grading: {
                pointValue: question.points,
                correctAnswers: {
                  answers: [{ value: question.correctAnswer }],
                },
              },
            },
          },
        },
        location: { index },
        updateMask: "questionItem.question.grading",
      },
    });
  });
  if (correctAnswerRequests.length) {
    await formsApi.forms.batchUpdate({
      formId: created.formId,
      requestBody: { requests: correctAnswerRequests },
    });
  }
  // Write the same GoogleFormQuestionStandard rows the tag screen writes, now
  // that Google has assigned the real question ids.
  if (resolvedStandards.size > 0) {
    const taggedBy = actorId || null;
    const writes = [];
    questionIds.forEach((item, index) => {
      const standardId = resolvedStandards.get(index);
      if (!standardId) return;
      writes.push({
        updateOne: {
          filter: {
            school: schoolId,
            assignment: assignment._id,
            questionId: item.questionId,
          },
          update: { $set: { standard: standardId, taggedBy } },
          upsert: true,
        },
      });
    });
    if (writes.length) {
      await GoogleFormQuestionStandard.bulkWrite(writes);
    }
  }
  const responderUri =
    created.responderUri ||
    `https://docs.google.com/forms/d/${created.formId}/viewform`;
  let responderUrl;
  try {
    responderUrl = new URL(responderUri);
  } catch {
    throw new Error("Google Forms returned an invalid responder URL.");
  }
  if (
    responderUrl.protocol !== "https:" ||
    responderUrl.hostname !== "docs.google.com" ||
    !responderUrl.pathname.startsWith("/forms/")
  ) {
    throw new Error("Google Forms returned an unsafe responder URL.");
  }
  return {
    formId: created.formId,
    responderUri: responderUrl.href,
    ownerUserId: toId(user._id),
    questions: questionIds.map((item, index) => {
      const question = normalizedQuestions[index];
      return {
        questionId: item.questionId,
        itemId: item.itemId,
        title: item.title,
        type: question.type,
        points: question.points,
        ...(question.type === "short_answer"
          ? { modelAnswer: question.modelAnswer, rubric: question.rubric }
          : {}),
      };
    }),
    objectivePoints,
  };
};

const responseAnswers = (response, questions, gradingByQuestion) =>
  Object.entries(response.answers || {}).map(([questionId, answer]) => {
    const grade = answer.grade || {};
    const question = questions.find((item) => item.questionId === questionId);
    const values = (answer.textAnswers?.answers || []).map((item) =>
      String(item.value || "").slice(0, 5000),
    );
    const rawScore = grade.score;
    let score =
      rawScore === null ||
      rawScore === undefined ||
      rawScore === "" ||
      !Number.isFinite(Number(rawScore))
        ? null
        : Number(rawScore);
    const correctAnswers = gradingByQuestion.get(questionId)?.correctAnswers || [];
    const correct = typeof grade.correct === "boolean"
      ? grade.correct
      : question?.type !== "short_answer" && correctAnswers.length > 0
        ? values.some((value) => correctAnswers.includes(String(value).trim().toLowerCase()))
        : null;
    // Google omits grade.score for a wrong answer, so a known-wrong objective
    // answer scores 0 and a known-correct one scores the question's points.
    // Short answers stay ungraded until the teacher approves them.
    const points = Number(question?.points);
    if (
      question?.type !== "short_answer" &&
      Number.isFinite(points) &&
      points > 0 &&
      score === null
    ) {
      if (correct === false) score = 0;
      else if (correct === true) score = points;
    }
    return {
      questionId,
      question: question?.title || "",
      values,
      score,
      correct,
    };
  });

/** Stable fingerprint of a response's answers, so a changed reply can be detected after grading. */
export const googleFormResponseVersion = (answers = []) => {
  const payload = (Array.isArray(answers) ? answers : [])
    .map((answer) => [
      String(answer?.questionId || ""),
      (Array.isArray(answer?.values) ? answer.values : []).map((value) =>
        String(value ?? "").trim(),
      ),
    ])
    .sort(([left], [right]) => left.localeCompare(right));
  return createHash("sha256").update(JSON.stringify(payload)).digest("hex");
};

export const syncGoogleQuizResponses = async ({
  assignment,
  actorId,
  schoolId,
}) => {
  if (
    !isGoogleFormsEnabledForSchool(schoolId) ||
    !assignment.metadata?.googleForm?.formId
  ) {
    const error = new Error("This assignment has no active Google Form.");
    error.code = "FORM_NOT_FOUND";
    throw error;
  }
  const formOwnerId = assignment.metadata.googleForm.ownerUserId || actorId;
  const { auth } =
    await googleFormsOAuthService.getAuthorizedClient(formOwnerId);
  const formsApi = getGoogle().forms({ version: "v1", auth });
  const { data: form } = await formsApi.forms.get({
    formId: assignment.metadata.googleForm.formId,
  });
  if (form.settings?.emailCollectionType !== "VERIFIED") {
    const error = new Error(
      "This Google Form must collect verified respondent emails before responses can be matched to students.",
    );
    error.code = "EMAIL_VERIFICATION_REQUIRED";
    throw error;
  }
  const questions = assignment.metadata.googleForm.questions || [];
  const gradingByQuestion = formAnswerGrading(form);
  const students = await Student.find({
    school: schoolId,
    academicYear: assignment.academicYear,
    currentClass: assignment.class,
    status: "active",
    ...(assignment.scope === "selected_students"
      ? { _id: { $in: assignment.studentIds } }
      : {}),
  })
    .populate("user", "email")
    .select("_id user email studentEmail firstName lastName");
  const studentsByEmail = new Map();
  for (const student of students) {
    const studentEmails = [
      student.user?.email,
      student.studentEmail,
      student.email,
    ]
      .map((email) =>
        String(email || "")
          .trim()
          .toLowerCase(),
      )
      .filter(Boolean);
    for (const email of new Set(studentEmails)) {
      const mappedStudent = studentsByEmail.get(email);
      if (mappedStudent && toId(mappedStudent._id) !== toId(student._id)) {
        studentsByEmail.set(email, null);
      } else if (!studentsByEmail.has(email)) {
        studentsByEmail.set(email, student);
      }
    }
  }

  let nextPageToken;
  let imported = 0;
  let unmatched = 0;
  let updatedGrades = 0;
  do {
    const { data } = await formsApi.forms.responses.list({
      formId: assignment.metadata.googleForm.formId,
      pageSize: 5000,
      pageToken: nextPageToken,
    });
    for (const response of data.responses || []) {
      const email = String(response.respondentEmail || "")
        .trim()
        .toLowerCase();
      const student = email ? studentsByEmail.get(email) : null;
      if (!student) {
        unmatched += 1;
        continue;
      }
      const submittedAt = new Date(
        response.lastSubmittedTime || response.createTime || Date.now(),
      );
      const previous = await GoogleFormSubmission.findOne({
        school: schoolId,
        assignment: assignment._id,
        student: student._id,
      })
        .select("submittedAt")
        .lean();
      if (previous?.submittedAt && previous.submittedAt > submittedAt) continue;
      // An explicit null/missing totalScore means "not available" (e.g. the
      // form has ungraded questions); Number(null) would turn it into a real
      // zero, so only coerce values that are actually present.
      const rawTotalScore = response.totalScore;
      const score =
        rawTotalScore === null ||
        rawTotalScore === undefined ||
        rawTotalScore === "" ||
        !Number.isFinite(Number(rawTotalScore))
          ? null
          : Number(rawTotalScore);
      const answers = responseAnswers(response, questions, gradingByQuestion);
      const responseVersion = googleFormResponseVersion(answers);
      await GoogleFormSubmission.findOneAndUpdate(
        { school: schoolId, assignment: assignment._id, student: student._id },
        {
          $set: {
            googleResponseId: response.responseId,
            studentEmail: email,
            status:
              assignment.dueDate && submittedAt > assignment.dueDate
                ? "late"
                : "submitted",
            submittedAt,
            score,
            possibleScore:
              assignment.metadata.googleForm.objectivePoints || null,
            answers,
          },
        },
        { upsert: true, new: true, runValidators: true },
      );
      imported += 1;

      // A changed reply invalidates earlier suggestions/approvals, but never
      // deletes them: the teacher must review the new version explicitly.
      const grading = await GoogleFormGrading.findOne({
        school: schoolId,
        assignment: assignment._id,
        student: student._id,
      })
        .select("status responseVersion")
        .lean();
      if (
        grading &&
        ["suggested", "approved"].includes(grading.status) &&
        grading.responseVersion !== responseVersion
      ) {
        await GoogleFormGrading.updateOne(
          { _id: grading._id },
          { $set: { status: "stale" } },
        );
      }

      const hasShortAnswer = questions.some(
        (question) => question.type === "short_answer",
      );
      const possibleScore = Number(
        assignment.metadata.googleForm.objectivePoints || 0,
      );
      if (score !== null && possibleScore > 0 && !hasShortAnswer) {
        // Sync only rewrites grades it created itself; teacher edits and
        // approved review grades are never overwritten.
        const existingGrade = await Grade.findOne({
          school: schoolId,
          assignment: assignment._id,
          student: student._id,
        })
          .select("gradingSource")
          .lean();
        if (existingGrade && existingGrade.gradingSource !== "google_forms") {
          continue;
        }
        const marks = Math.min(
          Number(assignment.maxMarks),
          Math.max(0, (score / possibleScore) * Number(assignment.maxMarks)),
        );
        const month = submittedAt.getUTCMonth() + 1;
        const { gradeType, category } = gradeTypeCategoryFromAssignmentKey(
          assignment.assignmentTypeKey,
        );
        await Grade.findOneAndUpdate(
          {
            school: schoolId,
            assignment: assignment._id,
            student: student._id,
          },
          {
            $set: {
              marks,
              maxMarks: Number(assignment.maxMarks),
              date: submittedAt,
              month,
              semester: await resolveSemesterForDate(schoolId, submittedAt),
              title: assignment.title,
              description: assignment.instructions || "",
              category,
              notes: "Score synced from Google Forms",
              remarks: "",
              subject: assignment.subject,
              class: assignment.class,
              teacher: assignment.teacher,
              academicYear: assignment.academicYear,
              gradeType,
              assignment: assignment._id,
              gradingSource: "google_forms",
              lessonPlanIds: assignment.lessonPlanIds || [],
            },
            $setOnInsert: { school: schoolId, student: student._id },
          },
          {
            upsert: true,
            new: true,
            setDefaultsOnInsert: true,
            runValidators: true,
          },
        );
        updatedGrades += 1;
      }
    }
    nextPageToken = data.nextPageToken;
  } while (nextPageToken);

  return { imported, unmatched, updatedGrades };
};

const round2 = (value) => Math.round(value * 100) / 100;

/**
 * Google's own total covers only the auto-graded questions, so a quiz with
 * short answers has to be totalled here: the choice points plus the short
 * answers the teacher has actually approved. Nothing is added to the total
 * before approval — an AI suggestion is not a grade yet. Short-answer points
 * come from the assignment's own question list, never from stored grading, so
 * a removed question cannot inflate a total.
 */
const combinedScore = ({ row, grading, shortAnswerMax }) => {
  const objectiveScore =
    row.score === null ||
    row.score === undefined ||
    !Number.isFinite(Number(row.score))
      ? null
      : Number(row.score);
  const objectiveMax = Number(row.possibleScore) || 0;
  const totalMax = round2(objectiveMax + shortAnswerMax);
  if (shortAnswerMax === 0) {
    return { shortAnswerMax: 0, shortAnswerScore: null, totalScore: objectiveScore, totalMax };
  }
  const gradedQuestions = grading?.questions || [];
  if (grading?.status !== "approved") {
    return { shortAnswerMax, shortAnswerScore: null, totalScore: null, totalMax };
  }
  const shortAnswerScore = round2(
    Math.min(
      shortAnswerMax,
      gradedQuestions.reduce(
        (sum, entry) => sum + Number(entry.approvedScore ?? 0),
        0,
      ),
    ),
  );
  const objectivePart = objectiveScore ?? (objectiveMax > 0 ? null : 0);
  return {
    shortAnswerMax,
    shortAnswerScore,
    totalScore:
      objectivePart === null ? null : round2(objectivePart + shortAnswerScore),
    totalMax,
  };
};

export const listGoogleQuizSubmissions = async ({
  assignmentId,
  schoolId,
  assignment = null,
}) => {
  const rows = await GoogleFormSubmission.find({
    assignment: assignmentId,
    school: schoolId,
  })
    .populate("student", "firstName lastName studentId")
    .sort({ submittedAt: -1 })
    .lean();
  const gradingRows = await GoogleFormGrading.find({
    assignment: assignmentId,
    school: schoolId,
  })
    .select("student status responseVersion questions suggestedAt approvedAt error")
    .lean();
  const gradingByStudent = new Map(
    gradingRows.map((row) => [toId(row.student), row]),
  );
  const shortAnswerMax = round2(
    (assignment?.metadata?.googleForm?.questions || [])
      .filter((question) => question?.type === "short_answer")
      .reduce((sum, question) => sum + Number(question.points || 0), 0),
  );
  return rows.map((row) => {
    const grading = gradingByStudent.get(toId(row.student?._id)) || null;
    const totals = combinedScore({ row, grading, shortAnswerMax });
    return {
      id: toId(row._id),
      student: {
        id: toId(row.student?._id),
        name: `${row.student?.firstName || ""} ${row.student?.lastName || ""}`.trim(),
        studentId: row.student?.studentId || "",
      },
      submittedAt: row.submittedAt,
      status: row.status,
      score: row.score,
      possibleScore: row.possibleScore,
      shortAnswerMax: totals.shortAnswerMax,
      shortAnswerScore: totals.shortAnswerScore,
      totalScore: totals.totalScore,
      totalMax: totals.totalMax,
      answers: row.answers,
      gradingStatus: grading?.status || null,
      grading: grading
        ? {
            status: grading.status,
            responseVersion: grading.responseVersion || "",
            suggestedAt: grading.suggestedAt || null,
            approvedAt: grading.approvedAt || null,
            error: grading.error || "",
            questions: (grading.questions || []).map((question) => ({
              questionId: question.questionId,
              maxPoints: question.maxPoints,
              suggestedScore: question.suggestedScore ?? null,
              suggestedFeedback: question.suggestedFeedback || "",
              approvedScore: question.approvedScore ?? null,
              approvedFeedback: question.approvedFeedback || "",
              error: question.error || "",
            })),
          }
        : null,
    };
  });
};
