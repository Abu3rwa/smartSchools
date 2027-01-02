import { asyncHandler } from "../middleware/errorHandler.js";
import * as readingAssistantService from "../services/readingAssistantService.js";
import Student from "../models/Student.js";
import SimplifiedText from "../models/SimplifiedText.js";
import ReadingAssignment from "../models/ReadingAssignment.js";
import ReadingCompletion from "../models/ReadingCompletion.js";
import ReadingAnswerDraft from "../models/ReadingAnswerDraft.js";
import { stripLockedQuestions } from "../services/readingGate/response.js";
import { checkQuestionsOf, readingResults } from "../services/readingResults.js";
import { resolveAcademicYearForRequest } from "../helpers/academicYearScope.js";
import * as readingLevelWorkspaceService from "../services/readingLevelWorkspaceService.js";

const parseReadingLevel = (value) => {
  if (value === undefined || value === null || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : Number.NaN;
};

/**
 * @desc    List all texts (teacher)
 * @route   GET /api/reading/texts
 * @access  Private (Teacher, Admin)
 */
export const getTexts = asyncHandler(async (req, res) => {
  const { subjectArea } = req.query;
  const list = await readingAssistantService.getTexts(req.schoolId, {
    subjectArea,
    userId: req.user._id,
    isAdmin: req.user.role === "admin",
  });
  res.status(200).json({ success: true, data: list });
});

export const importReadingCsv = asyncHandler(async (req, res) => {
  const text = await readingAssistantService.createReadingFromCsv(
    req.schoolId,
    req.user._id,
    req.body
  );
  res.status(201).json({ success: true, message: "Reading imported successfully", data: text });
});

export const updateReadingSharing = asyncHandler(async (req, res) => {
  const text = await readingAssistantService.updateTextSharing(
    req.params.textId,
    req.schoolId,
    req.user._id,
    req.user.role === "admin",
    req.body?.isShared
  );
  res.status(200).json({ success: true, data: text });
});

export const updateReading = asyncHandler(async (req, res) => {
  const text = await readingAssistantService.updateReading(
    req.params.textId,
    req.schoolId,
    req.user._id,
    req.user.role === "admin",
    req.body
  );
  res.status(200).json({ success: true, message: "Reading updated successfully", data: text });
});

export const deleteReading = asyncHandler(async (req, res) => {
  const data = await readingAssistantService.archiveReading(
    req.params.textId,
    req.schoolId,
    req.user._id,
    req.user.role === "admin"
  );
  res.status(200).json({ success: true, message: "Reading deleted from the library", data });
});

/**
 * @desc    Get single text by id (teacher)
 * @route   GET /api/reading/texts/:textId
 * @access  Private (Teacher, Admin)
 */
export const getTextById = asyncHandler(async (req, res) => {
  const { textId } = req.params;
  const text = await readingAssistantService.getTextById(
    textId,
    req.schoolId,
    req.user._id,
    req.user.role === "admin"
  );
  res.status(200).json({ success: true, data: text });
});

/**
 * @desc    Get simplified text for current student
 * @route   GET /api/reading/simplify/:textId
 * @access  Private (Student)
 */
export const getSimplifiedForCurrentStudent = asyncHandler(async (req, res) => {
  const effectiveAcademicYear = resolveAcademicYearForRequest(req);
  const student = await Student.findOne({
    user: req.user._id,
    school: req.schoolId,
    academicYear: effectiveAcademicYear,
  });
  if (!student) {
    return res.status(404).json({
      success: false,
      message: `Student not found for academic year ${effectiveAcademicYear}`,
    });
  }

  const result = await readingAssistantService.getSimplifiedForStudent(
    req.params.textId,
    student._id,
    req.schoolId,
    effectiveAcademicYear,
    {
      requireAssignment: true,
      assignmentId: req.query.assignmentId || null,
      requestedLevel: parseReadingLevel(req.query.level),
    }
  );
  const completion = await ReadingCompletion.findOne({
    school: req.schoolId,
    student: student._id,
    assignment: result.assignmentId,
  }).select("responses completedAt correctCount totalCount").lean();
  const savedResponses = completion?.responses || [];
  result.savedAnswers = Object.fromEntries(
    savedResponses.map(({ questionId, answer }) => [questionId, answer])
  );
  result.completed = Boolean(completion?.completedAt);
  result.completedAt = completion?.completedAt
    ? new Date(completion.completedAt).toISOString()
    : null;
  const { questionResults, questionsUpdated, savedAnswersMatched } = readingResults(
    result.comprehensionQuestions,
    completion
  );
  result.savedAnswersMatched = savedAnswersMatched;
  result.questionsUpdated = questionsUpdated;
  if (questionResults) result.questionResults = questionResults;
  let draftAnswers = {};
  if (!completion?.completedAt) {
    const draft = await ReadingAnswerDraft.findOne({
      school: req.schoolId,
      student: student._id,
      assignment: result.assignmentId,
    }).select("answers").lean();
    draftAnswers = draft?.answers
      ? Object.fromEntries(
        draft.answers instanceof Map ? draft.answers.entries() : Object.entries(draft.answers)
      )
      : {};
  }
  result.draftAnswers = draftAnswers;
  result.score = completion?.completedAt && completion.totalCount > 0
    ? { correctCount: completion.correctCount, totalCount: completion.totalCount }
    : null;

  stripLockedQuestions(result);

  for (const field of ["comprehensionQuestions", "criticalThinkingQuestions"]) {
    const safeQuestions = (result.text[field] || []).map((question) => {
      const studentQuestion = { ...question };
      delete studentQuestion.correctIndex;
      delete studentQuestion.standardCode;
      return studentQuestion;
    });
    result.text[field] = safeQuestions;
    result[field] = safeQuestions;
  }
  res.status(200).json({ success: true, data: result });
});

/**
 * @desc    Get simplified text for a specific student (teacher view)
 * @route   GET /api/reading/simplify/:textId/:studentId
 * @access  Private (Teacher, Admin)
 */
export const getSimplified = asyncHandler(async (req, res) => {
  const { textId, studentId } = req.params;
  const effectiveAcademicYear = resolveAcademicYearForRequest(req);
  const student = await Student.findOne({
    _id: studentId,
    school: req.schoolId,
    academicYear: effectiveAcademicYear,
  }).select("_id");
  if (!student) {
    return res.status(404).json({
      success: false,
      message: `Student not found for academic year ${effectiveAcademicYear}`,
    });
  }

  const result = await readingAssistantService.getSimplifiedForStudent(
    textId,
    studentId,
    req.schoolId,
    effectiveAcademicYear,
    { requestedLevel: parseReadingLevel(req.query.level) }
  );
  res.status(200).json({ success: true, data: result });
});

/**
 * @desc    Start (or resume) the reading timer for an assignment
 * @route   POST /api/reading/read-start
 * @access  Private (Student)
 */
export const startReading = asyncHandler(async (req, res) => {
  const effectiveAcademicYear = resolveAcademicYearForRequest(req);
  const student = await Student.findOne({
    user: req.user._id,
    school: req.schoolId,
    academicYear: effectiveAcademicYear,
  }).select("_id");
  if (!student) {
    return res.status(404).json({
      success: false,
      message: `Student not found for academic year ${effectiveAcademicYear}`,
    });
  }
  const { assignmentId } = req.body || {};
  if (!assignmentId) {
    return res.status(400).json({ success: false, message: "assignmentId is required" });
  }
  const level = parseReadingLevel(req.body?.level);
  if (Number.isNaN(level)) {
    return res.status(400).json({ success: false, message: "level must be a number." });
  }

  const data = await readingAssistantService.startReading(
    req.schoolId,
    student._id,
    assignmentId,
    effectiveAcademicYear,
    level
  );
  res.status(200).json({ success: true, data });
});

/**
 * @desc    Confirm the student finished reading, unlocking the questions
 * @route   POST /api/reading/read-finish
 * @access  Private (Student)
 */
export const finishReading = asyncHandler(async (req, res) => {
  const effectiveAcademicYear = resolveAcademicYearForRequest(req);
  const student = await Student.findOne({
    user: req.user._id,
    school: req.schoolId,
    academicYear: effectiveAcademicYear,
  }).select("_id");
  if (!student) {
    return res.status(404).json({
      success: false,
      message: `Student not found for academic year ${effectiveAcademicYear}`,
    });
  }
  const { assignmentId } = req.body || {};
  if (!assignmentId) {
    return res.status(400).json({ success: false, message: "assignmentId is required" });
  }
  const level = parseReadingLevel(req.body?.level);
  if (Number.isNaN(level)) {
    return res.status(400).json({ success: false, message: "level must be a number." });
  }

  const data = await readingAssistantService.finishReading(
    req.schoolId,
    student._id,
    assignmentId,
    effectiveAcademicYear,
    level
  );
  res.status(200).json({ success: true, data });
});

/**
 * @desc    Credit visible reading time on the server
 * @route   POST /api/reading/read-heartbeat
 * @access  Private (Student)
 */
export const recordReadingHeartbeat = asyncHandler(async (req, res) => {
  const effectiveAcademicYear = resolveAcademicYearForRequest(req);
  const student = await Student.findOne({
    user: req.user._id,
    school: req.schoolId,
    academicYear: effectiveAcademicYear,
  }).select("_id");
  if (!student) {
    return res.status(404).json({
      success: false,
      message: `Student not found for academic year ${effectiveAcademicYear}`,
    });
  }
  const { assignmentId } = req.body || {};
  if (!assignmentId) {
    return res.status(400).json({ success: false, message: "assignmentId is required" });
  }
  const level = parseReadingLevel(req.body?.level);
  if (Number.isNaN(level)) {
    return res.status(400).json({ success: false, message: "level must be a number." });
  }

  const data = await readingAssistantService.recordReadingHeartbeat(
    req.schoolId,
    student._id,
    assignmentId,
    effectiveAcademicYear,
    level
  );
  res.status(200).json({ success: true, data });
});

/**
 * @desc    Update progress after comprehension quiz
 * @route   PATCH /api/reading/update-progress
 * @access  Private (Student)
 */
export const updateProgress = asyncHandler(async (req, res) => {
  const effectiveAcademicYear = resolveAcademicYearForRequest(req);
  const student = await Student.findOne({
    user: req.user._id,
    school: req.schoolId,
    academicYear: effectiveAcademicYear,
  });
  if (!student) {
    return res.status(404).json({
      success: false,
      message: `Student not found for academic year ${effectiveAcademicYear}`,
    });
  }

  const { textId, answers, shortAnswers = {}, assignmentId } = req.body;
  const submittedLevel = parseReadingLevel(req.body?.level);
  if (Number.isNaN(submittedLevel)) {
    return res.status(400).json({
      success: false,
      message: "level must be a number.",
    });
  }
  if (!textId || !assignmentId || !answers || typeof answers !== "object" || Array.isArray(answers)
    || !shortAnswers || typeof shortAnswers !== "object" || Array.isArray(shortAnswers)) {
    return res.status(400).json({
      success: false,
      message: "textId, assignmentId, and answer selections are required",
    });
  }

  const text = await SimplifiedText.findOne({ _id: textId, school: req.schoolId })
    .select("comprehensionQuestions criticalThinkingQuestions simplifiedVersions")
    .lean();
  if (!text) return res.status(404).json({ success: false, message: "Reading not found" });
  const levelTargets = (text.simplifiedVersions || [])
    .map((version) => Number(version?.targetLevel))
    .filter((level) => Number.isFinite(level));
  const completionLevel = levelTargets.length ? submittedLevel : null;
  if (completionLevel !== null && !levelTargets.includes(completionLevel)) {
    return res.status(400).json({
      success: false,
      message: "That level is not available for this reading.",
      code: "READING_LEVEL_INVALID",
    });
  }
  const assignment = await ReadingAssignment.findOne({
    _id: assignmentId,
    school: req.schoolId,
    text: textId,
    students: student._id,
    isActive: true,
    ...(effectiveAcademicYear ? { academicYear: effectiveAcademicYear } : {}),
  }).select("_id");
  if (!assignment) {
    return res.status(404).json({ success: false, message: "Active reading assignment not found" });
  }

  const questions = checkQuestionsOf(text.comprehensionQuestions);
  const expectedIds = new Set(questions.map((question) => String(question._id)));
  const providedIds = Object.keys(answers);
  const missing = [...expectedIds].filter((id) => !providedIds.includes(id));
  const extra = providedIds.filter((id) => !expectedIds.has(id));
  if (missing.length || extra.length) {
    return res.status(400).json({
      success: false,
      message: "Answer every objective question before submitting.",
      code: "READING_ANSWERS_INCOMPLETE",
      data: { missing },
    });
  }
  let correctCount = 0;
  for (const question of questions) {
    const answer = answers[String(question._id)];
    if (!["number", "string"].includes(typeof answer) || String(answer).trim() === "") {
      return res.status(400).json({ success: false, message: "One or more answer selections are invalid." });
    }
    const selectedIndex = Number(answer);
    if (!Number.isInteger(selectedIndex) || selectedIndex < 0 || selectedIndex >= question.options.length) {
      return res.status(400).json({ success: false, message: "One or more answer selections are invalid." });
    }
    if (selectedIndex === question.correctIndex) correctCount += 1;
  }
  const shortQuestions = new Set(
    (text.criticalThinkingQuestions || []).map((question) => String(question._id))
  );
  if (Object.keys(shortAnswers).some((id) => !shortQuestions.has(id))
    || Object.values(shortAnswers).some((answer) => typeof answer !== "string" || answer.length > 10000)) {
    return res.status(400).json({ success: false, message: "One or more short answers are invalid." });
  }

  const profile = await readingAssistantService.updateProgress(
    student._id,
    textId,
    correctCount,
    questions.length,
    req.schoolId,
    assignmentId || null,
    effectiveAcademicYear,
    { ...shortAnswers, ...answers },
    completionLevel
  );
  const { questionResults } = readingResults(questions, {
    completedAt: new Date(),
    correctCount,
    totalCount: questions.length,
    responses: Object.entries(answers).map(([questionId, answer]) => ({ questionId, answer })),
  });
  res.status(200).json({
    success: true,
    message: "Progress updated",
    data: {
      ...(typeof profile.toObject === "function" ? profile.toObject() : profile),
      score: { correctCount, totalCount: questions.length },
      ...(questionResults ? { questionResults } : {}),
    },
  });
});

/**
 * @desc    Save the student's answers in progress
 * @route   PUT /api/reading/answers-draft
 * @access  Private (Student)
 */
export const saveAnswersDraft = asyncHandler(async (req, res) => {
  const effectiveAcademicYear = resolveAcademicYearForRequest(req);
  const student = await Student.findOne({
    user: req.user._id,
    school: req.schoolId,
    academicYear: effectiveAcademicYear,
  }).select("_id");
  if (!student) {
    return res.status(404).json({
      success: false,
      message: `Student not found for academic year ${effectiveAcademicYear}`,
    });
  }

  const { assignmentId, textId, answers } = req.body || {};
  if (!assignmentId || !textId || !answers || typeof answers !== "object" || Array.isArray(answers)) {
    return res.status(400).json({
      success: false,
      message: "assignmentId, textId, and answers are required",
    });
  }
  const entries = Object.entries(answers);
  if (entries.length > 60) {
    return res.status(400).json({
      success: false,
      message: "answers can include at most 60 entries",
    });
  }
  if (entries.some(([, answer]) => typeof answer !== "string" || answer.length > 10000)) {
    return res.status(400).json({
      success: false,
      message: "One or more answers are invalid.",
    });
  }

  const data = await readingAssistantService.saveAnswerDraft(
    req.schoolId,
    student._id,
    { assignmentId, textId, answers, academicYear: effectiveAcademicYear }
  );
  res.status(200).json({ success: true, data });
});

/**
 * @desc    Evaluate student's critical thinking answer and return AI feedback
 * @route   POST /api/reading/evaluate-answer
 * @access  Private (Student)
 */
export const evaluateCriticalThinkingAnswer = asyncHandler(async (req, res) => {
  const {
    textId,
    question,
    studentAnswer,
    textExcerpt,
    requestedLanguages,
    primaryLanguage,
    secondaryLanguage,
    language
  } = req.body;
  const effectiveAcademicYear = resolveAcademicYearForRequest(req);

  if (!question || studentAnswer === undefined) {
    return res.status(400).json({
      success: false,
      message: "question and studentAnswer are required",
    });
  }

  const student = await Student.findOne({
    user: req.user._id,
    school: req.schoolId,
    academicYear: effectiveAcademicYear,
  })
    .select("_id")
    .lean();
  if (!student) {
    return res.status(404).json({
      success: false,
      message: `Student not found for academic year ${effectiveAcademicYear}`,
    });
  }

  const result = await readingAssistantService.evaluateCriticalThinkingAnswer(
    req.schoolId,
    {
      textId,
      question,
      studentAnswer: String(studentAnswer || ""),
      textExcerpt,
      requestedLanguages,
      primaryLanguage,
      secondaryLanguage,
      language,
      assignmentId: req.body.assignmentId || null,
      academicYear: effectiveAcademicYear,
      tracking: {
        schoolId: req.schoolId,
        userId: req.user._id,
        studentId: student?._id,
        entityType: "SimplifiedText",
        entityId: textId || undefined,
      },
    }
  );
  res.status(200).json({ success: true, data: result });
});

/**
 * @desc    Create assignment (teacher assigns text to class or students)
 * @route   POST /api/reading/assign
 * @access  Private (Teacher, Admin)
 */
export const createAssignment = asyncHandler(async (req, res) => {
  const { textId, classId, studentIds, dueDate, instructions, fluency, readingGate, isPublished, publishAt, evidenceUse } = req.body;
  const effectiveAcademicYear = resolveAcademicYearForRequest(req);
  const schoolStartMonth = req.school?.settings?.academicYearStartMonth;

  if (!textId) {
    return res.status(400).json({
      success: false,
      message: "textId is required",
    });
  }

  const assignment = await readingAssistantService.createAssignment(
    req.schoolId,
    { textId, classId, studentIds, dueDate, instructions, fluency, readingGate, isPublished, publishAt, evidenceUse },
    req.user._id,
    effectiveAcademicYear,
    schoolStartMonth,
    req.user.role === "admin"
  );
  res.status(201).json({
    success: true,
    message: "Assignment created",
    data: assignment,
  });
});

/**
 * @desc    List assignments for current student
 * @route   GET /api/reading/assignments
 * @access  Private (Student)
 */
export const myAssignments = asyncHandler(async (req, res) => {
  const effectiveAcademicYear = resolveAcademicYearForRequest(req);
  const student = await Student.findOne({
    user: req.user._id,
    school: req.schoolId,
    academicYear: effectiveAcademicYear,
  });
  if (!student) {
    return res.status(404).json({
      success: false,
      message: `Student not found for academic year ${effectiveAcademicYear}`,
    });
  }

  const assignments = await readingAssistantService.getAssignmentsForStudent(
    student._id,
    req.schoolId,
    effectiveAcademicYear
  );
  res.status(200).json({ success: true, data: assignments });
});

/**
 * @desc    The student's reading book for the year (locked chapters as stubs)
 * @route   GET /api/reading/book
 * @access  Private (Student)
 */
export const getMyBook = asyncHandler(async (req, res) => {
  const effectiveAcademicYear = resolveAcademicYearForRequest(req);
  const student = await Student.findOne({
    user: req.user._id,
    school: req.schoolId,
    academicYear: effectiveAcademicYear,
  })
    .select("_id")
    .lean();
  if (!student) {
    return res.status(404).json({
      success: false,
      message: `Student not found for academic year ${effectiveAcademicYear}`,
    });
  }

  const chapters = await readingAssistantService.getBookForStudent(
    student._id,
    req.schoolId,
    effectiveAcademicYear
  );
  res.status(200).json({
    success: true,
    data: { academicYear: effectiveAcademicYear, chapters },
  });
});

/**
 * @desc    Remove an assignment for its students (keeps the submitted work)
 * @route   DELETE /api/reading/assignments/:assignmentId
 * @access  Private (Teacher who assigned it, Admin)
 */
export const removeAssignment = asyncHandler(async (req, res) => {
  const data = await readingAssistantService.removeAssignment(
    req.schoolId,
    req.params.assignmentId,
    req.user._id,
    req.user.role === "admin"
  );
  res.status(200).json({
    success: true,
    message: "Reading removed for students",
    data,
  });
});

/**
 * @desc    Publish, unpublish, or schedule one assignment
 * @route   PATCH /api/reading/assignments/:assignmentId/publish
 * @access  Private (Teacher who assigned it, Admin)
 */
export const updateAssignmentPublish = asyncHandler(async (req, res) => {
  const data = await readingAssistantService.updateAssignmentPublish(
    req.schoolId,
    req.params.assignmentId,
    req.user._id,
    req.user.role === "admin",
    req.body || {}
  );
  res.status(200).json({ success: true, message: "Publishing updated", data });
});

/**
 * @desc    Choose what an assignment's answers count for in Academic Excellence
 * @route   PATCH /api/reading/assignments/:assignmentId/evidence-use
 * @access  Private (Teacher who assigned it, Admin)
 */
export const updateAssignmentEvidenceUse = asyncHandler(async (req, res) => {
  const data = await readingAssistantService.updateAssignmentEvidenceUse(
    req.schoolId,
    req.params.assignmentId,
    req.user._id,
    req.user.role === "admin",
    req.body || {}
  );
  res.status(200).json({ success: true, message: "Assignment updated", data });
});

/**
 * @desc    List assignments (teacher: filter by class/text)
 * @route   GET /api/reading/assignments/teacher
 * @access  Private (Teacher, Admin)
 */
export const getTeacherAssignments = asyncHandler(async (req, res) => {
  const { classId, textId, academicYear } = req.query;
  const effectiveAcademicYear = resolveAcademicYearForRequest(req, academicYear);
  const list = await readingAssistantService.getAssignmentsForTeacher(
    req.schoolId,
    { classId, textId },
    effectiveAcademicYear
  );
  res.status(200).json({ success: true, data: list, academicYear: effectiveAcademicYear });
});

/**
 * @desc    Per-student results and saved answers for one reading assignment
 * @route   GET /api/reading/assignments/:assignmentId/results
 * @access  Private (Teacher, Admin)
 */
export const getAssignmentResults = asyncHandler(async (req, res) => {
  const data = await readingAssistantService.getAssignmentResults(
    req.schoolId,
    req.params.assignmentId
  );
  res.status(200).json({ success: true, data });
});

export const getClassReadingLevels = asyncHandler(async (req, res) => {
  const data = await readingLevelWorkspaceService.getClassLevelReport({
    schoolId: req.schoolId,
    classId: req.params.classId,
    userId: req.user._id,
    isAdmin: req.user.role === "admin",
    academicYear: resolveAcademicYearForRequest(req),
  });
  res.status(200).json({ success: true, data });
});

export const updateStudentReadingLevel = asyncHandler(async (req, res) => {
  const data = await readingLevelWorkspaceService.updateStudentReadingLevel({
    schoolId: req.schoolId,
    studentId: req.params.studentId,
    userId: req.user._id,
    isAdmin: req.user.role === "admin",
    mode: req.body?.mode,
    level: req.body?.level,
    academicYear: resolveAcademicYearForRequest(req),
  });
  res.status(200).json({ success: true, data });
});
