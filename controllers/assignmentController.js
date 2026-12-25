import Assignment from "../models/Assignment.js";
import AssignmentType from "../models/AssignmentType.js";
import { gradeTypeCategoryFromAssignmentKey } from "../utils/assignmentGradeCategory.js";
import GrammarTest from "../models/GrammarTest.js";
import Class from "../models/Class.js";
import Grade from "../models/Grade.js";
import Notification from "../models/Notification.js";
import Student from "../models/Student.js";
import { classRosterFilter, classRostersFilter } from "../helpers/classRoster.js";
import Teacher from "../models/Teacher.js";
import LessonPlan from "../models/LessonPlan.js";
import notificationService from "../services/notificationService.js";
import { getParentLinkedStudents } from "../services/parentDashboardService.js";
import {
  uploadPrivateFile,
  getSignedUrl,
  deleteFile,
} from "../services/firebaseStorageService.js";
import { asyncHandler } from "../middleware/errorHandler.js";
import { resolveAcademicYearForRequest } from "../helpers/academicYearScope.js";
import {
  getTeacherClassIds,
  isTeacherAuthorizedForClassSubject,
  resolveTeacherProfile,
} from "../helpers/teacherScoping.js";
import { ensureDefaultAssignmentTypes } from "./assignmentTypeController.js";
import { validateGradeLessonPlanLinks } from "../helpers/gradeLessonPlanLinks.js";
import { generateAssignmentReminder } from "../helpers/assignmentReminderAi.js";
import logger from "../utils/logger.js";
import AssignmentClassroomLink from "../models/AssignmentClassroomLink.js";
import GoogleFormSubmission from "../models/GoogleFormSubmission.js";
import GoogleFormGrading from "../models/GoogleFormGrading.js";
import StandardAssignment from "../models/StandardAssignment.js";
import {
  ASSESSMENT_KIND,
  deriveAssessmentKind,
} from "../utils/assessmentKind.js";
import PracticeAttempt from "../models/PracticeAttempt.js";
import {
  loadPracticeSessions,
  summarizePracticeSessions,
} from "../services/practicePlan.js";
import { loadSupportLocks } from "../services/curriculumLoop/supportRecheckLock.js";
import { withoutCode } from "../utils/questionQuality.js";
import StandardQuestionPool from "../models/StandardQuestionPool.js";
import StandardsGradebookEntry from "../models/StandardsGradebookEntry.js";
import WritingAssignment from "../models/WritingAssignment.js";
import WritingProject from "../models/WritingProject.js";
import { isAssessmentResultVisible } from "../services/assessment/resultVisibility.js";
import { getAssessmentConfig } from "../services/assessment/gradebookTotals.js";
import { getCategories, resolveSemesterForDate } from "../services/gradebookConfigService.js";
import { normalizeGradebookCategoryKey } from "../utils/gradebookCategories.js";
import { getClassIdsForAcademicYear } from "../helpers/academicYearScope.js";
import { isValidAcademicYear } from "../utils/academicYear.js";
import {
  boundFeedItems,
  buildFeedSearchText,
  compareFeedItems,
  matchesFeedState,
  paginateFeedItems,
  parseLimitParam,
  parsePageParam,
} from "../utils/studentAssignmentFeed.js";
import { syncAssignmentToClassroom } from "../services/classroomPublishService.js";
import {
  InAppQuizError,
  materializeInAppQuiz,
  resolveInAppQuizResultsVisibility,
  sanitizeInAppQuizQuestions,
  syncInAppQuizWindow,
} from "../services/inAppQuizService.js";
import {
  createGoogleQuiz,
  listGoogleQuizSubmissions,
  validateGoogleFormQuestions,
} from "../services/googleFormsAssignmentService.js";
import { buildQuizResults } from "../services/quizResultsPresenter.js";
import {
  buildStudentFormResult,
  googleFormResultState,
} from "../services/assessment/studentFormResult.js";
import { ATTEMPT_SCORE_FIELDS } from "../services/assessment/attemptScore.js";
import { isGoogleFormsEnabledForSchool } from "../config/googleFormsConfig.js";
import {
  extractDocumentText,
  isSupportedDocumentMime,
} from "../services/documentTextExtraction.js";
import {
  clampDraftCount,
  draftQuestionsFromLessonPlans,
  draftQuestionsFromText,
  normalizeDraftTypes,
} from "../services/assignmentQuestionAiService.js";
import { draftLessonSummaryFromText } from "../services/lessonSummaryAiService.js";
import {
  draftAssignmentBriefFromText,
  normalizeBriefSourceUsage,
} from "../services/assignmentBriefAiService.js";
import googleDriveFileService from "../services/googleDriveFileService.js";

const toId = (value) => (value == null ? "" : String(value));
const refId = (value) =>
  value && typeof value === "object"
    ? toId(value._id || value.id)
    : toId(value);
const hasGoogleForm = (assignment) =>
  assignment?.assignmentTypeKey === "google_form" ||
  Boolean(assignment?.metadata?.googleForm);

/**
 * Best-effort Google Classroom sync. The app-side operation has already succeeded, so this never throws;
 * the outcome is returned for the response and recorded on the link for later retry.
 */
const runClassroomSync = async (req, assignment, createIfMissing) => {
  try {
    const result = await syncAssignmentToClassroom({
      assignment,
      actor: req.user,
      createIfMissing,
    });
    if (result.skipped) return undefined;
    return {
      ok: Boolean(result.ok),
      code: result.code,
      message: result.message,
      link: result.link,
    };
  } catch (error) {
    logger.error("Unexpected Google Classroom sync error", {
      message: error?.message,
    });
    return undefined;
  }
};

/** Safely coerce a value that may be a JSON-stringified array (from FormData) into a real array. */
const toArray = (v, fallback = []) => {
  if (Array.isArray(v)) return v;
  if (typeof v === "string") {
    try {
      const parsed = JSON.parse(v);
      if (Array.isArray(parsed)) return parsed;
    } catch {
      /* ignore */
    }
  }
  return fallback;
};

const parseBoolean = (value, fallback = false) => {
  if (typeof value === "boolean") return value;
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    if (["true", "1", "yes", "on"].includes(normalized)) return true;
    if (["false", "0", "no", "off"].includes(normalized)) return false;
  }
  return fallback;
};

const NOTIFY_AUDIENCES = new Set(["students", "parents", "both"]);

const parseNotifyAudience = (value, fallback = "both") => {
  const normalized = String(value || "")
    .trim()
    .toLowerCase();
  if (NOTIFY_AUDIENCES.has(normalized)) return normalized;

  const fallbackNormalized = String(fallback || "")
    .trim()
    .toLowerCase();
  if (NOTIFY_AUDIENCES.has(fallbackNormalized)) return fallbackNormalized;

  return "both";
};

const parseDate = (value, fallback = null) => {
  if (value === undefined || value === null || value === "") return fallback;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed;
};

const normalizeScope = (value, studentIds = []) => {
  const normalized = String(value || "")
    .trim()
    .toLowerCase();
  if (normalized === "selected_students" || normalized === "selected") {
    return studentIds.length > 0 ? "selected_students" : "class";
  }
  return "class";
};

const parsePositiveNumber = (value, fallback) => {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return parsed;
};

/**
 * In-app quiz config lives in `metadata.inAppQuiz` until it is published, when a
 * General-test StandardAssignment is linked. Students only ever see the link and
 * counts; the answer key stays teacher-only.
 */
const mapInAppQuizSummary = (assignment, { includeAnswerKey = false } = {}) => {
  const inApp = assignment?.metadata?.inAppQuiz;
  if (!inApp) return null;
  const questionCount = Number(inApp.questionCount) || (
    Array.isArray(inApp.questions) ? inApp.questions.length : 0
  );
  return {
    standardAssignmentId: toId(inApp.standardAssignmentId) || null,
    questionCount,
    gradebookCategory: normalizeGradebookCategoryKey(inApp.gradebookCategory) || null,
    resultsVisibility: resolveInAppQuizResultsVisibility(inApp.resultsVisibility),
    isPublished: Boolean(inApp.standardAssignmentId),
    ...(includeAnswerKey && Array.isArray(inApp.questions)
      ? { questions: inApp.questions }
      : {}),
  };
};

const mapAssignmentSummary = (
  assignment,
  { includeAnswerKey = false, submission = null } = {},
) => {
  const linkedLessonPlans = Array.isArray(assignment.lessonPlanIds)
    ? assignment.lessonPlanIds
        .map((lesson) => {
          const id = toId(lesson?._id || lesson);
          if (!id) return null;
          return {
            id,
            title: lesson?.title || "",
            date: lesson?.date || null,
          };
        })
        .filter(Boolean)
    : [];

  const inAppQuizSummary = mapInAppQuizSummary(assignment, { includeAnswerKey });

  return {
    id: assignment._id,
    title: assignment.title || "",
    summary: assignment.summary || "",
    instructions: assignment.instructions || "",
    assignmentType: assignment.assignmentType
      ? {
          id: toId(assignment.assignmentType?._id || assignment.assignmentType),
          key:
            assignment.assignmentType?.key ||
            assignment.assignmentTypeKey ||
            "",
          name:
            assignment.assignmentType?.name ||
            assignment.assignmentTypeName ||
            "",
        }
      : {
          id: "",
          key: assignment.assignmentTypeKey || "",
          name: assignment.assignmentTypeName || "",
        },
    assignedDate: assignment.assignedDate || null,
    dueDate: assignment.dueDate || null,
    status: assignment.status || "draft",
    scope: assignment.scope || "class",
    studentIds: Array.isArray(assignment.studentIds)
      ? assignment.studentIds.map((studentId) => toId(studentId))
      : [],
    excusedStudentIds: Array.isArray(assignment.excusedStudentIds)
      ? assignment.excusedStudentIds.map((studentId) => toId(studentId))
      : [],
    lessonPlanIds: linkedLessonPlans.map((lesson) => lesson.id),
    lessonPlans: linkedLessonPlans,
    links: Array.isArray(assignment.links)
      ? assignment.links.map((link) => ({
          _id: toId(link._id),
          type: link.type || "external_url",
          title: link.title || "",
          url: link.url || "",
          refId: link.refId ? toId(link.refId) : null,
          classId: link.classId ? toId(link.classId) : null,
        }))
      : [],
    attachments: Array.isArray(assignment.attachments)
      ? assignment.attachments.map((att) => ({
          _id: toId(att._id),
          fileName: att.fileName || "",
          mimeType: att.mimeType || "",
          size: att.size || 0,
          storageKey: att.storageKey || "",
          url: att.url || "",
        }))
      : [],
    driveAttachments: Array.isArray(assignment.driveAttachments)
      ? assignment.driveAttachments.map((att) => ({
          fileId: att.fileId || "",
          fileName: att.fileName || "",
          mimeType: att.mimeType || "",
          size: att.size || 0,
          webViewLink: att.webViewLink || "",
          iconLink: att.iconLink || "",
          visibility: att.visibility === "private" ? "private" : "students",
          uploadedAt: att.uploadedAt || null,
        }))
      : [],
    maxMarks: Number(assignment.maxMarks ?? 10),
    isGraded: assignment.isGraded !== false,
    // The same category this assignment's grade row is written under, so the
    // student filter and card speak the gradebook's language. An in-app quiz
    // records its released score under the quiz's own category.
    gradebookCategory:
      inAppQuizSummary?.gradebookCategory ||
      (assignment.isGraded !== false
        ? gradeTypeCategoryFromAssignmentKey(
            assignment.assignmentTypeKey || assignment.assignmentType?.key,
          ).category
        : null),
    gradebookMarks: inAppQuizSummary
      ? Number(assignment.maxMarks ?? inAppQuizSummary.questionCount ?? 0) || null
      : assignment.isGraded !== false
        ? Number(assignment.maxMarks ?? 10)
        : null,
    allowLateSubmission: assignment.allowLateSubmission === true,
    notifyOnAssign: assignment.notifyOnAssign !== false,
    notifyAudience: parseNotifyAudience(assignment.notifyAudience, "both"),
    notifyOnGrade: assignment.notifyOnGrade !== false,
    googleForm:
      hasGoogleForm(assignment) && assignment.metadata?.googleForm
        ? {
            formId: assignment.metadata.googleForm.formId || "",
            responderUri: assignment.metadata.googleForm.responderUri || "",
            questions: (assignment.metadata.googleForm.questions || []).map(
              (question) => ({
                questionId: question.questionId || "",
                itemId: question.itemId || "",
                title: question.title || "",
                type: question.type,
                points: Number(question.points || 0),
                ...(includeAnswerKey
                  ? {
                      options: question.options || [],
                      correctAnswer: question.correctAnswer || "",
                      modelAnswer: question.modelAnswer || "",
                      rubric: question.rubric || "",
                    }
                  : {}),
              }),
            ),
            submission: submission
              ? {
                  status: submission.status,
                  submittedAt: submission.submittedAt,
                }
              : null,
          }
        : null,
    inAppQuiz: inAppQuizSummary,
    // The quiz id the hub routes to for "take"/"results", mirroring how a
    // grammar test points at its linked StandardAssignment.
    practiceAssignmentId: inAppQuizSummary?.standardAssignmentId || null,
    publishedAt: assignment.publishedAt || null,
    createdAt: assignment.createdAt || null,
    academicYear: assignment.academicYear || "",
    class: assignment.class
      ? {
          id: toId(assignment.class?._id || assignment.class),
          name: assignment.class?.name || "",
          grade: assignment.class?.grade ?? null,
          section: assignment.class?.section || "",
        }
      : null,
    subject: assignment.subject
      ? {
          id: toId(assignment.subject?._id || assignment.subject),
          name: assignment.subject?.name || "",
          code: assignment.subject?.code || "",
        }
      : null,
  };
};

// Students and parents must never receive the targeting/excusal lists of an
// assignment; they only learn whether they themselves are excused.
const toStudentFacingSummary = (summary, { studentId = null } = {}) => {
  const { excusedStudentIds, ...rest } = summary;
  delete rest.studentIds;
  delete rest.scope;
  return {
    ...rest,
    driveAttachments: (summary.driveAttachments || []).filter(
      (att) => att.visibility !== "private",
    ),
    isExcused: Boolean(
      studentId && (excusedStudentIds || []).includes(toId(studentId)),
    ),
  };
};

const mapGrammarTestSummary = (grammarTest) => ({
  id: grammarTest._id,
  title: grammarTest.title || "Grammar Test",
  instructions: "Complete the assigned grammar test in the practice workspace.",
  assignmentType: {
    id: "",
    key: "grammar_test",
    name: "Grammar Test",
  },
  assignedDate:
    grammarTest.questionWorkflow?.publishedAt || grammarTest.createdAt || null,
  dueDate: grammarTest.practiceConfig?.availability?.endAt || null,
  status: "published",
  scope:
    Array.isArray(grammarTest.students) && grammarTest.students.length > 0
      ? "selected_students"
      : "class",
  studentIds: Array.isArray(grammarTest.students)
    ? grammarTest.students.map((studentId) => toId(studentId))
    : [],
  excusedStudentIds: [],
  lessonPlanIds: [],
  lessonPlans: [],
  links: [],
  attachments: [],
  maxMarks: Number(grammarTest.assessmentConfig?.maxMarks || 100),
  allowLateSubmission: false,
  notifyOnAssign: grammarTest.notifyStudents !== false,
  notifyAudience: grammarTest.notifyParents === false ? "students" : "both",
  notifyOnGrade: false,
  publishedAt: grammarTest.questionWorkflow?.publishedAt || null,
  academicYear: grammarTest.academicYear || "",
  isGrammarTest: true,
  assessmentKind: ASSESSMENT_KIND.GRAMMAR_TEST,
  closesAt: grammarTest.practiceConfig?.availability?.endAt || null,
  timeLimitSeconds: grammarTest.practiceConfig?.timeLimitSeconds ?? null,
  practiceAssignmentId: toId(grammarTest.linkedAssignment),
  class: grammarTest.class
    ? {
        id: toId(grammarTest.class?._id || grammarTest.class),
        name: grammarTest.class?.name || "",
        grade: grammarTest.class?.grade ?? null,
        section: grammarTest.class?.section || "",
      }
    : null,
  subject: grammarTest.subject
    ? {
        id: toId(grammarTest.subject?._id || grammarTest.subject),
        name: grammarTest.subject?.name || "",
        code: grammarTest.subject?.code || "",
      }
    : null,
});

const resolveTargetStudentsForAssignment = async (assignment) => {
  const query = {
    school: assignment.school,
    ...(await classRosterFilter({
      schoolId: assignment.school,
      classId: assignment.class,
    })),
  };
  if (assignment.scope === "selected_students") {
    const ids = Array.isArray(assignment.studentIds)
      ? assignment.studentIds
      : [];
    query._id = { $in: ids };
  }
  return Student.find(query)
    .select("_id firstName lastName arabicName studentId parentInfo email")
    .lean({ virtuals: true });
};

/**
 * Per-assignment grading progress for the list view. Target students are the
 * active roster of the assignment's class (narrowed to selected students when
 * the assignment was scoped that way), so counts stay accurate as students
 * leave the class.
 */
export const buildAssignmentProgressMap = async ({
  schoolId,
  assignments = [],
}) => {
  const progressById = new Map();
  if (!Array.isArray(assignments) || assignments.length === 0)
    return progressById;

  const classIds = [
    ...new Set(
      assignments.map((assignment) => refId(assignment.class)).filter(Boolean),
    ),
  ];
  const assignmentIds = assignments.map((assignment) => assignment._id);

  const inAppQuizByAssignment = new Map(
    assignments
      .map((assignment) => [
        refId(assignment._id),
        toId(assignment.metadata?.inAppQuiz?.standardAssignmentId),
      ])
      .filter(([, quizId]) => quizId),
  );
  const inAppQuizIds = [...new Set(inAppQuizByAssignment.values())];

  const roster = await classRostersFilter({ schoolId, classIds });
  const [studentRows, gradeRows, inAppQuizEntries] = await Promise.all([
    Student.find({ school: schoolId, ...roster.filter })
      .select("_id currentClass")
      .lean(),
    Grade.find({
      school: schoolId,
      assignment: { $in: assignmentIds },
    })
      .select("assignment student")
      .lean(),
    inAppQuizIds.length > 0
      ? StandardsGradebookEntry.find({
          school: schoolId,
          assignment: { $in: inAppQuizIds },
          status: { $in: ["submitted", "released"] },
        })
          .select("assignment student status metadata.pendingReviewCount")
          .lean()
      : [],
  ]);

  const activeByClass = new Map();
  for (const student of studentRows) {
    const classId = roster.classIdOf(student);
    if (!activeByClass.has(classId)) activeByClass.set(classId, new Set());
    activeByClass.get(classId).add(refId(student._id));
  }

  const gradedByAssignment = new Map();
  for (const grade of gradeRows) {
    const assignmentId = refId(grade.assignment);
    if (!gradedByAssignment.has(assignmentId))
      gradedByAssignment.set(assignmentId, new Set());
    gradedByAssignment.get(assignmentId).add(refId(grade.student));
  }
  const assignmentByQuiz = new Map(
    [...inAppQuizByAssignment].map(([assignmentId, quizId]) => [
      quizId,
      assignmentId,
    ]),
  );
  for (const entry of inAppQuizEntries) {
    if (Number(entry?.metadata?.pendingReviewCount || 0) > 0) continue;
    const assignmentId = assignmentByQuiz.get(refId(entry.assignment));
    if (!assignmentId) continue;
    if (!gradedByAssignment.has(assignmentId))
      gradedByAssignment.set(assignmentId, new Set());
    gradedByAssignment.get(assignmentId).add(refId(entry.student));
  }

  for (const assignment of assignments) {
    const assignmentId = refId(assignment._id);
    const activeStudentIds =
      activeByClass.get(refId(assignment.class)) || new Set();

    let targetStudentIds = activeStudentIds;
    if (assignment.scope === "selected_students") {
      const selectedIds = new Set(
        (Array.isArray(assignment.studentIds) ? assignment.studentIds : []).map(
          refId,
        ),
      );
      targetStudentIds = new Set(
        [...activeStudentIds].filter((studentId) => selectedIds.has(studentId)),
      );
    }

    const gradedIds = gradedByAssignment.get(assignmentId) || new Set();
    // Excuses only remove a student from the denominator while they have no grade:
    // a grade created elsewhere (e.g. Google Form sync) keeps them counted.
    const excusedIds = new Set(
      (Array.isArray(assignment.excusedStudentIds)
        ? assignment.excusedStudentIds
        : []
      )
        .map(refId)
        .filter((studentId) => studentId && !gradedIds.has(studentId)),
    );
    if (excusedIds.size > 0) {
      targetStudentIds = new Set(
        [...targetStudentIds].filter((studentId) => !excusedIds.has(studentId)),
      );
    }

    const gradedCount = [...targetStudentIds].filter((studentId) =>
      gradedIds.has(studentId),
    ).length;
    const studentCount = targetStudentIds.size;

    progressById.set(assignmentId, {
      studentCount,
      gradedCount,
      percent:
        studentCount > 0 ? Math.round((gradedCount / studentCount) * 100) : 0,
    });
  }

  return progressById;
};

const verifyTeacherCanAccessAssignment = async (req, assignment) => {
  if (req.user.role !== "teacher") return true;
  const teacher = await resolveTeacherProfile(req);
  if (!teacher) return false;

  if (toId(assignment.teacher) === toId(teacher._id)) return true;
  return isTeacherAuthorizedForClassSubject(
    teacher._id,
    toId(assignment.class),
    toId(assignment.subject),
  );
};

const resolveAssignmentType = async ({
  schoolId,
  assignmentTypeId,
  assignmentTypeKey,
}) => {
  if (assignmentTypeId) {
    return AssignmentType.findOne({
      _id: assignmentTypeId,
      school: schoolId,
      isActive: true,
    });
  }
  if (assignmentTypeKey) {
    return AssignmentType.findOne({
      school: schoolId,
      key: String(assignmentTypeKey).trim().toLowerCase(),
      isActive: true,
    });
  }
  return null;
};

const sendAssignPostedNotifications = async ({
  assignment,
  students,
  createdBy,
  audience = "both",
}) => {
  if (!Array.isArray(students) || students.length === 0) return;

  const resolvedAudience = parseNotifyAudience(
    audience,
    parseNotifyAudience(assignment?.notifyAudience, "both"),
  );
  const sendToParents =
    resolvedAudience === "parents" || resolvedAudience === "both";
  const sendToStudents =
    resolvedAudience === "students" || resolvedAudience === "both";
  if (!sendToParents && !sendToStudents) return;

  await Promise.allSettled(
    students.flatMap((student) => {
      const notifications = [];
      if (sendToParents) {
        notifications.push(
          notificationService.sendAssignmentPostedNotification({
            studentId: student._id,
            assignment,
            createdBy,
          }),
        );
      }
      if (sendToStudents) {
        notifications.push(
          notificationService.sendStudentAssignmentPostedNotification({
            studentId: student._id,
            assignment,
            createdBy,
          }),
        );
      }
      return notifications;
    }),
  );
};

const HTTP_URL_RE = /^https?:\/\/.+/i;

const validateLinks = (rawLinks) => {
  if (!Array.isArray(rawLinks) || rawLinks.length === 0) return [];
  const MAX_LINKS = 10;
  const validTypes = new Set([
    "external_url",
    "assessment",
    "practice_objective",
  ]);
  const validated = [];
  for (const link of rawLinks.slice(0, MAX_LINKS)) {
    const type = String(link?.type || "")
      .trim()
      .toLowerCase();
    if (!validTypes.has(type)) continue;
    const title = String(link?.title || "")
      .trim()
      .slice(0, 200);
    if (type === "external_url") {
      const url = String(link?.url || "").trim();
      if (!HTTP_URL_RE.test(url)) continue;
      validated.push({ type, title, url, refId: null, classId: null });
    } else {
      const refId = toId(link?.refId);
      if (!refId) continue;
      validated.push({
        type,
        title,
        url: "",
        refId,
        classId: link?.classId ? toId(link.classId) : null,
      });
    }
  }
  return validated;
};

const uploadAttachmentFiles = async (files, schoolId, assignmentId) => {
  if (!Array.isArray(files) || files.length === 0) return [];
  const results = [];
  for (const file of files) {
    const ext = file.originalname ? file.originalname.split(".").pop() : "bin";
    const safeName = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const destinationPath = `schools/${schoolId}/assignments/${assignmentId}/${safeName}`;
    const { fileRef } = await uploadPrivateFile(
      file.buffer,
      file.mimetype,
      destinationPath,
    );
    results.push({
      fileName: file.originalname || safeName,
      mimeType: file.mimetype || "application/octet-stream",
      size: file.size || file.buffer.length,
      storageKey: fileRef,
      url: "",
    });
  }
  return results;
};

const draftSourceError = (message, code, statusCode = 400) => {
  const error = new Error(message);
  error.code = code;
  error.statusCode = statusCode;
  return error;
};

/**
 * One source, two ways in: the file the teacher just picked, or a Drive file
 * already attached to this assignment. The Drive path reuses the stored file
 * instead of making the teacher upload it a second time.
 */
const resolveDraftSourceText = async (req, usage) => {
  if (req.file) {
    return extractDocumentText({
      buffer: req.file.buffer,
      mimeType: req.file.mimetype,
      usage,
    });
  }

  const sourceFileId = String(req.body?.sourceFileId || "").trim();
  if (!sourceFileId) return null;

  const assignmentId = toId(req.body?.assignmentId);
  if (!assignmentId) {
    throw draftSourceError(
      "Save the assignment before drafting from a Drive file.",
      "DRAFT_SOURCE_REQUIRED",
    );
  }
  const assignment = await Assignment.findOne({
    _id: assignmentId,
    school: req.schoolId,
  }).lean();
  if (!assignment) {
    throw draftSourceError(
      "This assignment was not found. Refresh and try again.",
      "DRAFT_ASSIGNMENT_NOT_FOUND",
      404,
    );
  }
  const canAccess = await verifyTeacherCanAccessAssignment(req, assignment);
  if (!canAccess) {
    throw draftSourceError(
      "You are not authorized to use this assignment's files.",
      "DRAFT_NOT_AUTHORIZED",
      403,
    );
  }

  const source = (assignment.driveAttachments || []).find(
    (entry) => String(entry.fileId) === sourceFileId,
  );
  if (!source) {
    throw draftSourceError(
      "That file is not attached to this assignment. Choose it from the list or add it again.",
      "DRAFT_SOURCE_REQUIRED",
    );
  }
  if (!isSupportedDocumentMime(source.mimeType)) {
    throw draftSourceError(
      "AI can read PDF, JPG, PNG or WebP files. Choose a different source file.",
      "DOCUMENT_TYPE_UNSUPPORTED",
    );
  }

  let buffer;
  try {
    buffer = await googleDriveFileService.downloadFile(
      req.user._id,
      String(source.fileId),
    );
  } catch (error) {
    if (error?.code === "DRIVE_FILE_NOT_CONNECTED") {
      throw draftSourceError(
        "Connect Google Drive for attachments before drafting from this file.",
        "DRIVE_FILE_NOT_CONNECTED",
        403,
      );
    }
    if (error?.code === "DRIVE_FILE_NOT_FOUND" || error?.statusCode === 404) {
      throw draftSourceError(
        "The Drive file is no longer available. Upload it again or choose another source.",
        "DRIVE_FILE_NOT_FOUND",
        404,
      );
    }
    throw draftSourceError(
      "Google Drive could not open this file. Upload it again, or choose another source.",
      "DRIVE_FILE_API_FAILED",
      502,
    );
  }

  return extractDocumentText({
    buffer,
    mimeType: source.mimeType,
    usage,
  });
};

const deleteAttachmentFiles = async (attachments) => {
  if (!Array.isArray(attachments) || attachments.length === 0) return;
  await Promise.allSettled(
    attachments.map((att) => deleteFile(att.storageKey || att.url)),
  );
};

const sendAssignGradedNotifications = async ({
  assignment,
  gradedRows,
  createdBy,
}) => {
  if (!Array.isArray(gradedRows) || gradedRows.length === 0) return;

  // Deduplicate by studentId — keep only the last entry per student
  const uniqueByStudent = new Map();
  for (const row of gradedRows) {
    const sid = toId(row.studentId);
    if (sid) uniqueByStudent.set(sid, row);
  }
  const deduplicatedRows = [...uniqueByStudent.values()];

  // Skip students who already received a graded notification for this assignment
  // within the last 2 minutes (guards against rapid double-submissions)
  const recentCutoff = new Date(Date.now() - 2 * 60 * 1000);
  const recentNotifications = await Notification.find({
    type: "assignment_graded",
    "metadata.assignmentId": String(assignment._id),
    student: { $in: deduplicatedRows.map((r) => r.studentId) },
    createdAt: { $gte: recentCutoff },
  })
    .select("student")
    .lean();
  const recentlyNotifiedStudents = new Set(
    recentNotifications.map((n) => toId(n.student)),
  );

  const rowsToNotify = deduplicatedRows.filter(
    (row) => !recentlyNotifiedStudents.has(toId(row.studentId)),
  );
  if (rowsToNotify.length === 0) return;

  await Promise.allSettled(
    rowsToNotify.flatMap((row) => [
      notificationService.sendAssignmentGradedNotification({
        studentId: row.studentId,
        assignment,
        grade: row.grade,
        createdBy,
      }),
      notificationService.sendStudentAssignmentGradedNotification({
        studentId: row.studentId,
        assignment,
        grade: row.grade,
        createdBy,
      }),
    ]),
  );
};

export const getAssignments = asyncHandler(async (req, res) => {
  await ensureDefaultAssignmentTypes(req.schoolId, req.user._id);

  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
  const allowYearOverride =
    req.user.role === "admin" || req.user.role === "super_admin";
  const academicYear = resolveAcademicYearForRequest(
    req,
    req.query.academicYear,
    {
      allowOverride: allowYearOverride,
    },
  );

  const query = {
    school: req.schoolId,
    academicYear,
  };

  const classId = toId(req.query.classId || req.query.class);
  const subjectId = toId(req.query.subjectId || req.query.subject);
  const status = String(req.query.status || "")
    .trim()
    .toLowerCase();
  const assignmentTypeKey = String(
    req.query.assignmentTypeKey || req.query.type || "",
  )
    .trim()
    .toLowerCase();

  if (classId) query.class = classId;
  if (subjectId) query.subject = subjectId;
  if (status && ["draft", "published", "closed", "archived"].includes(status))
    query.status = status;
  if (assignmentTypeKey) query.assignmentTypeKey = assignmentTypeKey;

  if (req.user.role === "teacher") {
    const teacher = await resolveTeacherProfile(req);
    if (!teacher) {
      return res
        .status(403)
        .json({ success: false, message: "Teacher profile not found" });
    }
    const allowedClassIds = await getTeacherClassIds(teacher._id);
    const allowedSet = new Set(allowedClassIds.map((id) => toId(id)));
    if (classId && !allowedSet.has(classId)) {
      return res.json({
        success: true,
        data: {
          items: [],
          pagination: { page, limit, total: 0, totalPages: 0 },
        },
      });
    }
    if (!classId) query.class = { $in: [...allowedSet] };
  }

  const [rows, total] = await Promise.all([
    Assignment.find(query)
      .populate("assignmentType", "key name")
      .populate("class", "name grade section")
      .populate("subject", "name code")
      .populate("lessonPlanIds", "title date")
      .sort({ assignedDate: -1, createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Assignment.countDocuments(query),
  ]);

  const progressById = await buildAssignmentProgressMap({
    schoolId: req.schoolId,
    assignments: rows,
  });

  res.json({
    success: true,
    data: {
      items: rows.map((row) => {
        const summary = mapAssignmentSummary(row, { includeAnswerKey: true });
        return {
          ...summary,
          progress: progressById.get(toId(row._id)) || {
            studentCount: 0,
            gradedCount: 0,
            percent: 0,
          },
        };
      }),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    },
  });
});

export const getMyAssignmentsForStudent = asyncHandler(async (req, res) => {
  const academicYear = resolveAcademicYearForRequest(req);
  const student = await Student.findOne({
    user: req.user._id,
    school: req.schoolId,
    academicYear,
    status: "active",
  }).select("_id currentClass academicYear");

  if (!student) {
    return res
      .status(404)
      .json({ success: false, message: "Student profile not found" });
  }

  const classId = toId(student.currentClass);
  if (!classId) {
    return res.json({ success: true, data: { items: [] } });
  }

  const now = new Date();
  const [rows, grammarTests] = await Promise.all([
    Assignment.find({
      school: req.schoolId,
      academicYear,
      class: classId,
      status: { $in: ["published", "closed"] },
      $or: [
        { scope: "class" },
        { scope: "selected_students", studentIds: student._id },
        { studentIds: student._id },
      ],
    })
      .populate("assignmentType", "key name")
      .populate("class", "name grade section")
      .populate("subject", "name code")
      .populate("lessonPlanIds", "title date")
      .sort({ dueDate: 1, assignedDate: -1, createdAt: -1 })
      .lean(),
    GrammarTest.find({
      school: req.schoolId,
      academicYear,
      class: classId,
      isActive: true,
      isEnabled: true,
      "questionWorkflow.status": "published",
      linkedAssignment: { $ne: null },
      $and: [
        {
          $or: [
            { students: { $size: 0 } },
            { students: { $exists: false } },
            { students: student._id },
          ],
        },
        {
          $or: [
            { "practiceConfig.availability.startAt": null },
            { "practiceConfig.availability.startAt": { $lte: now } },
          ],
        },
        {
          $or: [
            { "practiceConfig.availability.endAt": null },
            { "practiceConfig.availability.endAt": { $gte: now } },
          ],
        },
      ],
    })
      .populate("class", "name grade section")
      .populate("subject", "name code")
      .sort({ "practiceConfig.availability.endAt": 1, createdAt: -1 })
      .lean(),
  ]);
  const googleFormAssignmentIds = rows
    .filter(hasGoogleForm)
    .map((row) => row._id);
  const googleFormSubmissions =
    googleFormAssignmentIds.length > 0
      ? await GoogleFormSubmission.find({
          school: req.schoolId,
          student: student._id,
          assignment: { $in: googleFormAssignmentIds },
        })
          .select("assignment status submittedAt")
          .lean()
      : [];
  const submissionByAssignment = new Map(
    googleFormSubmissions.map((submission) => [
      toId(submission.assignment),
      submission,
    ]),
  );

  const items = [
    ...rows.map((row) =>
      toStudentFacingSummary(
        mapAssignmentSummary(row, {
          submission: submissionByAssignment.get(toId(row._id)) || null,
        }),
        { studentId: student._id },
      ),
    ),
    ...grammarTests.map((grammarTest) =>
      toStudentFacingSummary(mapGrammarTestSummary(grammarTest), {
        studentId: student._id,
      }),
    ),
  ];

  // The dashboard cards only need the newest few; the page itself uses the
  // paginated endpoint.
  res.json({
    success: true,
    data: { items: boundFeedItems(items, req.query?.limit) },
  });
});

const PRAGMATIC_ASSESSMENT_TYPE_KEYS = new Set(["quiz", "test", "exam"]);

const practiceTypeKeyOf = (row) =>
  String(row?.practiceConfig?.sessionType || "practice").toLowerCase();

const practiceTypeLabelOf = (sessionType) => {
  switch (sessionType) {
    case "assessment":
      return "Graded Assessment";
    case "homework":
      return "Homework";
    case "classwork":
      return "Classwork";
    default:
      return "Practice";
  }
};

const feedTypeKeyOf = ({ source, assignmentTypeKey, sessionType }) => {
  if (source === "grammar") return "grammar_test";
  if (source === "practice") return sessionType || "practice";
  const key = String(assignmentTypeKey || "").toLowerCase();
  if (key === "google_form") return "google_form";
  if (PRAGMATIC_ASSESSMENT_TYPE_KEYS.has(key)) return "assessment";
  return key || "assignment";
};

const buildPracticeFeedSummary = (row) => {
  const sessionType = practiceTypeKeyOf(row);
  const assessmentKind = deriveAssessmentKind(row);
  const hidesStandard =
    assessmentKind === ASSESSMENT_KIND.GENERAL_TEST ||
    assessmentKind === ASSESSMENT_KIND.GRAMMAR_TEST;
  const standard = row.standard && !hidesStandard
    ? {
        id: toId(row.standard?._id || row.standard),
        code: row.standard?.code || "",
        name: row.standard?.name || "",
        masteryThreshold: row.standard?.masteryThreshold ?? 80,
        masteryMinQuestions: row.standard?.masteryMinQuestions ?? 5,
      }
    : null;
  const config = row.practiceConfig || {};
  const resultsConfig = sessionType === "assessment" ? getAssessmentConfig(row) : null;
  // General tests carry the gradebook category their released score lands in.
  const gradebookCategory = normalizeGradebookCategoryKey(row.gradebookCategory);
  const gradebookMarks = sessionType === "assessment"
    ? Number(row.assessmentConfig?.maxMarks) || null
    : null;

  return {
    id: toId(row._id),
    title: row.title || standard?.name || "Practice assignment",
    instructions: row.instructions || "",
    assignmentType: {
      id: "",
      key: sessionType,
      name: practiceTypeLabelOf(sessionType),
    },
    assignedDate: row.createdAt || row.assignedDate || null,
    dueDate: config.availability?.endAt || null,
    status: row.isActive === false ? "closed" : "published",
    maxMarks: Number(config.questionLimit ?? 10),
    allowLateSubmission: false,
    publishedAt: config.availability?.startAt || row.createdAt || null,
    createdAt: row.createdAt || null,
    academicYear: row.academicYear || "",
    practiceAssignmentId: toId(row._id),
    assessmentKind,
    gradebookCategory: gradebookCategory || null,
    gradebookMarks,
    closesAt: config.availability?.endAt || null,
    timeLimitSeconds: config.timeLimitSeconds ?? null,
    standard,
    class: row.class
      ? {
          id: toId(row.class?._id || row.class),
          name: row.class?.name || "",
          grade: row.class?.grade ?? null,
          section: row.class?.section || "",
        }
      : null,
    subject: row.subject
      ? {
          id: toId(row.subject?._id || row.subject),
          name: row.subject?.name || "",
          code: row.subject?.code || "",
        }
      : null,
    practiceConfig: {
      sessionType,
      questionLimit: config.questionLimit ?? null,
      resultsVisibility: resultsConfig?.resultsVisibility || null,
      resultsReleaseAt: resultsConfig?.resultsReleaseAt || null,
    },
  };
};

const writingTotalPoints = (assignment) =>
  (assignment.rubric || []).reduce(
    (sum, item) => sum + (Number(item.maxScore) || 0),
    0,
  );

// Writing is a kind in the same hub; its workspace, drafts and feedback stay
// where they are, so the card only links to the existing project.
const buildWritingFeedSummary = (assignment, project) => {
  const totalPoints = writingTotalPoints(assignment);
  return {
    id: toId(assignment._id),
    title: assignment.title || "Writing task",
    instructions: assignment.instructions || "",
    assignmentType: { id: "", key: "writing", name: "Writing" },
    assignedDate: assignment.createdAt || null,
    dueDate: assignment.dueDate || null,
    status: assignment.isActive === false ? "closed" : "published",
    maxMarks: totalPoints,
    allowLateSubmission: false,
    publishedAt: assignment.createdAt || null,
    createdAt: assignment.createdAt || null,
    academicYear: assignment.academicYear || "",
    assessmentKind: "writing",
    gradebookCategory:
      normalizeGradebookCategoryKey(assignment.gradebookCategory) || "project",
    gradebookMarks: totalPoints || null,
    writingProjectId: project?._id ? toId(project._id) : "",
    writingStage: project?.stage || "not_started",
    writingDraftCount: project?.draftCount || 0,
    writingType: assignment.writingType || "essay",
    class: null,
    subject: null,
  };
};

const buildWritingProgress = (project) => {
  const stage = project?.stage || "not_started";
  let state = "in_progress";
  if (stage === "completed") state = "completed";
  else if (stage === "not_started") state = "not_started";
  else if (stage === "submitted" || stage === "feedback_ready") state = "submitted";
  return {
    ...emptyStudentProgress(null),
    state,
    submittedAt: null,
    isClosed: false,
  };
};

const emptyStudentProgress = (dueDate, extra = {}) => ({
  state: "not_started",
  submittedAt: null,
  score: null,
  maxScore: null,
  isReleased: true,
  syncStatus: null,
  lastSyncedAt: null,
  answeredCount: 0,
  questionLimit: null,
  masteryPercent: null,
  dueDate: dueDate || null,
  isClosed: false,
  allowLateSubmission: false,
  ...extra,
});

const buildClassAssignmentProgress = ({
  row,
  submission,
  grading,
  grade,
  isExcused,
}) => {
  const googleForm = hasGoogleForm(row);
  const dueDate = row.dueDate || null;
  const base = emptyStudentProgress(dueDate, {
    isClosed: ["closed", "archived"].includes(row.status),
    allowLateSubmission: row.allowLateSubmission === true,
  });

  if (isExcused) return { ...base, state: "excused" };

  if (!googleForm) {
    if (grade) {
      return {
        ...base,
        state: "completed",
        score: Number(grade.marks ?? 0),
        maxScore: Number(grade.maxMarks ?? row.maxMarks ?? 0),
      };
    }
    return { ...base, state: base.isClosed ? "closed" : "not_started" };
  }

  const maxScore =
    grade?.maxMarks ?? submission?.possibleScore ?? row.maxMarks ?? null;

  if (grading?.status === "failed") {
    return { ...base, state: "sync_failed", syncStatus: "failed", maxScore };
  }
  if (!submission) {
    return {
      ...base,
      state: base.isClosed ? "closed" : "not_started",
      maxScore,
    };
  }
  if (grading && ["pending", "suggested"].includes(grading.status)) {
    return {
      ...base,
      state: "awaiting_review",
      syncStatus: "awaiting",
      submittedAt: submission.submittedAt || null,
      lastSyncedAt: submission.submittedAt || null,
      maxScore,
    };
  }
  if (grade) {
    return {
      ...base,
      state: "graded",
      syncStatus: "synced",
      submittedAt: submission.submittedAt || null,
      lastSyncedAt: submission.submittedAt || null,
      score: Number(grade.marks ?? 0),
      maxScore,
    };
  }
  return {
    ...base,
    state: submission.status === "late" ? "late" : "submitted",
    syncStatus: "synced",
    submittedAt: submission.submittedAt || null,
    lastSyncedAt: submission.submittedAt || null,
    maxScore,
  };
};

export const buildPracticeProgress = ({
  sessionType,
  practiceConfig = {},
  assessmentConfig = {},
  entry,
  stats,
  standard,
  dueDate,
  now,
  isFinished = false,
}) => {
  const base = emptyStudentProgress(dueDate);

  if (sessionType === "assessment") {
    const status = entry?.status || "not_started";
    const isHandedIn = status === "submitted" || status === "released";
    // A test the student is still taking never shows a score, whatever the
    // results setting says.
    const visible =
      isHandedIn && isAssessmentResultVisible(assessmentConfig, entry, now);
    let state = "not_started";
    if (isHandedIn) state = visible ? "released" : "awaiting_release";
    else if (status === "in_progress") state = "in_progress";

    return {
      ...base,
      state,
      submittedAt: entry?.submittedAt || null,
      score: visible ? (entry?.score ?? null) : null,
      maxScore: visible ? (entry?.maxScore ?? null) : null,
      isReleased: visible,
      // totalAnswered counts marked answers only. An answer waiting for the
      // teacher is done for the student too.
      answeredCount:
        (entry?.totalAnswered || 0) +
        (entry?.metadata?.pendingReviewCount || 0),
      questionLimit: practiceConfig.questionLimit ?? null,
    };
  }

  const answered = Number(stats?.answered || 0);
  const correct = Number(stats?.correct || 0);
  const pendingReview = Number(stats?.pendingReview || 0);
  const percentage = answered > 0 ? Math.round((correct / answered) * 100) : 0;
  const threshold = Number(standard?.masteryThreshold ?? 80);
  const minQuestions = Number(standard?.masteryMinQuestions ?? 5);
  const mastered = answered >= minQuestions && percentage >= threshold;
  const state =
    answered === 0
      ? "not_started"
      : mastered
        ? "mastered"
        : isFinished
          ? "completed"
          : pendingReview > 0
            ? "needs_review"
            : "in_progress";

  return {
    ...base,
    state,
    answeredCount: answered,
    correctCount: correct,
    questionLimit: practiceConfig.questionLimit ?? null,
    masteryPercent: answered > 0 ? percentage : null,
  };
};

// What the student work list reads. The stored rows also hold question texts,
// answer keys and long instructions, which stay in the database.
const LIST_ASSIGNMENT_FIELDS =
  "-instructions -attachments -driveAttachments -links -lessonPlanIds -metadata.googleForm.questions";
const LIST_PRACTICE_FIELDS =
  "title standard class subject semester createdAt assignedDate dueDate isActive academicYear practiceConfig assessmentConfig gradebookCategory supportLink";

/**
 * One row of the whole-list answer. The full assignment is loaded when the
 * student opens it.
 */
export const toWorkListItem = (item) => ({
  id: item.id,
  title: item.title,
  feedType: item.feedType,
  assignmentType: item.assignmentType,
  subject: item.subject ? { id: item.subject.id, name: item.subject.name } : null,
  // Students see the skill's name, never its code.
  skill: item.standard?.name || "",
  standardId: item.standardId || null,
  semester: item.semester ?? null,
  opensAt: item.opensAt || null,
  assignedDate: item.assignedDate,
  dueDate: item.dueDate,
  closesAt: item.closesAt || null,
  status: item.status,
  timeLimitSeconds: item.timeLimitSeconds ?? null,
  assessmentKind: item.assessmentKind || null,
  gradebookCategory: item.gradebookCategory || null,
  gradebookMarks: item.gradebookMarks ?? null,
  practiceAssignmentId: item.practiceAssignmentId || null,
  practiceConfig: item.practiceConfig || null,
  practiceProgress: item.practiceProgress || null,
  supportLock: item.supportLock || null,
  ...(item.googleForm
    ? { googleForm: { responderUri: item.googleForm.responderUri } }
    : {}),
  ...(item.feedType === "writing"
    ? { writingProjectId: item.writingProjectId, writingStage: item.writingStage }
    : {}),
  studentProgress: item.studentProgress,
});

/**
 * How many questions each open practice asks. The database counts them, so no
 * question text is read for the list.
 */
const loadPracticeQuestionCounts = async ({ schoolId, practices }) => {
  if (practices.length === 0) return new Map();
  const pools = await StandardQuestionPool.aggregate([
    {
      $match: {
        school: schoolId,
        assignment: { $in: practices.map((row) => row._id) },
        status: "published",
        isActive: true,
      },
    },
    { $project: { assignment: 1, size: { $size: { $ifNull: ["$questions", []] } } } },
  ]);
  const sizes = new Map(pools.map((pool) => [toId(pool.assignment), pool.size]));
  return new Map(
    practices.map((row) => {
      const counts = [
        Number(row.practiceConfig?.questionLimit),
        sizes.get(toId(row._id)),
      ].filter((count) => count > 0);
      return [toId(row._id), counts.length > 0 ? Math.min(...counts) : null];
    }),
  );
};

export const getMyAssignmentsPaginated = asyncHandler(async (req, res) => {
  const requestedYear = String(req.query?.academicYear || "").trim();
  const academicYear = isValidAcademicYear(requestedYear)
    ? requestedYear
    : resolveAcademicYearForRequest(req);
  const requestedSemester = Number.parseInt(req.query?.semester, 10);
  const semester = [1, 2].includes(requestedSemester)
    ? requestedSemester
    : null;

  // One request for the student's whole list. The answer repeats `view`, so the
  // client can tell a server that does not know it yet and page instead.
  const wantsAll = req.query?.view === "all";
  const page = wantsAll ? 1 : parsePageParam(req.query?.page);
  const limit = parseLimitParam(req.query?.limit);
  const sort = ["assignedDate", "dueDate", "title"].includes(req.query?.sort)
    ? req.query.sort
    : "assignedDate";
  const typeFilter = String(req.query?.type || "").toLowerCase();
  const categoryFilter = normalizeGradebookCategoryKey(req.query?.category);
  const stateFilter = String(req.query?.state || "").toLowerCase();
  const subjectFilter = toId(req.query?.subject);
  const searchTerm = String(req.query?.q || "")
    .trim()
    .toLowerCase();

  const student = await Student.findOne({
    user: req.user._id,
    school: req.schoolId,
    academicYear,
    status: "active",
  })
    .select("_id currentClass academicYear")
    .lean();

  if (!student) {
    return res
      .status(404)
      .json({ success: false, message: "Student profile not found" });
  }

  const classId = toId(student.currentClass);
  if (!classId) {
    return res.json({
      success: true,
      data: {
        items: [],
        pagination: { page, limit, total: 0, totalPages: 0, hasMore: false },
        sourceErrors: [],
        facets: { subjects: [], categories: [] },
        academicYear,
        semester,
        ...(wantsAll ? { view: "all" } : {}),
      },
    });
  }

  const sourceErrors = [];
  const now = new Date();
  const yearClassIds = (
    await getClassIdsForAcademicYear({
      schoolId: req.schoolId,
      academicYear,
      candidateClassIds: [classId],
    }).catch(() => [])
  ).map(toId);
  const practiceClassIds = yearClassIds.length > 0 ? yearClassIds : [classId];

  const classWorkQuery = Assignment.find({
    school: req.schoolId,
    academicYear,
    class: classId,
    status: { $in: ["published", "closed"] },
    $or: [
      { scope: "class" },
      { scope: "selected_students", studentIds: student._id },
      { studentIds: student._id },
    ],
  })
    .populate("assignmentType", "key name")
    .populate("class", "name grade section")
    .populate("subject", "name code")
    .sort({ dueDate: 1, assignedDate: -1, createdAt: -1 });
  const assignmentQuery = (
    wantsAll
      ? classWorkQuery.select(LIST_ASSIGNMENT_FIELDS)
      : classWorkQuery.populate("lessonPlanIds", "title date")
  ).lean();

  const grammarQuery = GrammarTest.find({
    school: req.schoolId,
    academicYear,
    class: classId,
    isActive: true,
    isEnabled: true,
    "questionWorkflow.status": "published",
    linkedAssignment: { $ne: null },
    $and: [
      {
        $or: [
          { students: { $size: 0 } },
          { students: { $exists: false } },
          { students: student._id },
        ],
      },
      {
        $or: [
          { "practiceConfig.availability.startAt": null },
          { "practiceConfig.availability.startAt": { $lte: now } },
        ],
      },
      {
        $or: [
          { "practiceConfig.availability.endAt": null },
          { "practiceConfig.availability.endAt": { $gte: now } },
        ],
      },
    ],
  })
    .populate("class", "name grade section")
    .populate("subject", "name code")
    .select("-questions")
    .sort({ "practiceConfig.availability.endAt": 1, createdAt: -1 })
    .lean();

  const practiceWorkQuery = StandardAssignment.find({
    isActive: true,
    class: { $in: practiceClassIds },
    academicYear,
    $or: [
      { students: student._id },
      { students: { $size: 0 } },
      { students: { $exists: false } },
      { students: null },
    ],
    ...(semester
      ? {
          $and: [
            {
              $or: [
                { semester },
                { semester: { $exists: false } },
                { semester: null },
              ],
            },
          ],
        }
      : {}),
  })
    .populate(
      "standard",
      "code name category masteryThreshold masteryMinQuestions",
    )
    .populate("subject", "name code")
    .populate("class", "name grade section")
    .sort({ createdAt: -1 });
  const practiceQuery = (
    wantsAll ? practiceWorkQuery.select(LIST_PRACTICE_FIELDS) : practiceWorkQuery
  ).lean();

  // Writing tasks ride in the same hub; the workspace itself is unchanged.
  const writingQuery = WritingAssignment.find({
    school: req.schoolId,
    students: student._id,
    isActive: true,
    isTemplate: false,
    academicYear,
  })
    .select(
      "title instructions writingType topic dueDate createdAt academicYear gradebookCategory rubric isActive",
    )
    .sort({ dueDate: 1, createdAt: -1 })
    .lean();

  const [assignmentResult, grammarResult, practiceResult, writingResult] =
    await Promise.all(
      [
        assignmentQuery.then((value) => ({ ok: true, value })),
        grammarQuery.then((value) => ({ ok: true, value })),
        practiceQuery.then((value) => ({ ok: true, value })),
        writingQuery.then((value) => ({ ok: true, value })),
      ].map((promise) => promise.catch((error) => ({ ok: false, error }))),
    );

  const assignmentRows = assignmentResult.ok ? assignmentResult.value : [];
  const grammarRows = grammarResult.ok ? grammarResult.value : [];
  const practiceRows = practiceResult.ok ? practiceResult.value : [];
  const writingRows = writingResult.ok ? writingResult.value : [];
  if (!assignmentResult.ok)
    sourceErrors.push({
      source: "class_assignments",
      message: "Could not load class assignments",
    });
  if (!grammarResult.ok)
    sourceErrors.push({
      source: "grammar_tests",
      message: "Could not load grammar tests",
    });
  if (!practiceResult.ok)
    sourceErrors.push({
      source: "practice",
      message: "Could not load practice assignments",
    });
  if (!writingResult.ok)
    sourceErrors.push({
      source: "writing",
      message: "Could not load writing tasks",
    });

  const googleFormAssignmentIds = assignmentRows
    .filter(hasGoogleForm)
    .map((row) => row._id);
  const assignmentIds = assignmentRows.map((row) => row._id);
  const practiceAssignmentIds = practiceRows.map((row) => row._id);

  const settle = async (name, promise, fallback) => {
    try {
      return await promise;
    } catch {
      sourceErrors.push({ source: name, message: "Could not load progress" });
      return fallback;
    }
  };

  const writingProjects =
    writingRows.length > 0
      ? await settle(
          "writing_projects",
          WritingProject.find({
            school: req.schoolId,
            student: student._id,
            assignment: { $in: writingRows.map((row) => row._id) },
          })
            .select("assignment stage draftCount")
            .lean(),
          [],
        )
      : [];
  const writingProjectByAssignment = new Map(
    writingProjects.map((row) => [toId(row.assignment), row]),
  );

  const [
    submissions,
    gradings,
    grades,
    attemptStats,
    assessmentEntries,
    practiceSessions,
  ] = await Promise.all([
      googleFormAssignmentIds.length > 0
        ? settle(
            "google_form_submissions",
            GoogleFormSubmission.find({
              school: req.schoolId,
              student: student._id,
              assignment: { $in: googleFormAssignmentIds },
            })
              .select("assignment status submittedAt possibleScore")
              .lean(),
            [],
          )
        : [],
      googleFormAssignmentIds.length > 0
        ? settle(
            "google_form_grading",
            GoogleFormGrading.find({
              school: req.schoolId,
              student: student._id,
              assignment: { $in: googleFormAssignmentIds },
            })
              .select("assignment status")
              .lean(),
            [],
          )
        : [],
      assignmentIds.length > 0
        ? settle(
            "grades",
            Grade.find({
              school: req.schoolId,
              student: student._id,
              assignment: { $in: assignmentIds },
            })
              .sort({ date: -1, createdAt: -1 })
              .select("assignment marks maxMarks gradingSource")
              .lean(),
            [],
          )
        : [],
      practiceAssignmentIds.length > 0
        ? settle(
            "practice_attempts",
            PracticeAttempt.aggregate([
              {
                $match: {
                  school: req.schoolId,
                  student: student._id,
                  assignment: { $in: practiceAssignmentIds },
                  status: { $in: ["answered", "pending_review"] },
                },
              },
              {
                $group: {
                  _id: "$assignment",
                  answered: {
                    $sum: { $cond: [{ $eq: ["$status", "answered"] }, 1, 0] },
                  },
                  correct: {
                    $sum: {
                      $cond: [
                        {
                          $and: [
                            { $eq: ["$status", "answered"] },
                            { $eq: ["$isCorrect", true] },
                          ],
                        },
                        1,
                        0,
                      ],
                    },
                  },
                  pendingReview: {
                    $sum: {
                      $cond: [{ $eq: ["$status", "pending_review"] }, 1, 0],
                    },
                  },
                },
              },
            ]),
            [],
          )
        : [],
      practiceAssignmentIds.length > 0
        ? settle(
            "assessment_entries",
            StandardsGradebookEntry.find({
              school: req.schoolId,
              student: student._id,
              assignment: { $in: practiceAssignmentIds },
            })
              .select(
                "assignment status score maxScore totalAnswered submittedAt releasedAt metadata.pendingReviewCount",
              )
              .lean(),
            [],
          )
        : [],
      practiceAssignmentIds.length > 0
        ? settle(
            "practice_sessions",
            loadPracticeSessions({
              schoolId: req.schoolId,
              studentId: student._id,
              assignmentIds: practiceAssignmentIds,
            }),
            [],
          )
        : [],
    ]);
  const sessionSummaryOf = (id) =>
    summarizePracticeSessions(
      practiceSessions.filter((session) => toId(session.assignment) === id),
    );
  const isPracticeFinished = (id) => sessionSummaryOf(id).isComplete;

  const submissionByAssignment = new Map(
    submissions.map((row) => [toId(row.assignment), row]),
  );
  const gradingByAssignment = new Map(
    gradings.map((row) => [toId(row.assignment), row]),
  );
  const gradeByAssignment = new Map();
  for (const row of grades) {
    const key = toId(row.assignment);
    if (!gradeByAssignment.has(key)) gradeByAssignment.set(key, row);
  }
  const statsByAssignment = new Map(
    attemptStats.map((row) => [toId(row._id), row]),
  );
  const entryByAssignment = new Map(
    assessmentEntries.map((row) => [toId(row.assignment), row]),
  );
  const practiceById = new Map(practiceRows.map((row) => [toId(row._id), row]));

  const openPractices = practiceRows.filter(
    (row) =>
      practiceTypeKeyOf(row) !== "assessment" &&
      !isPracticeFinished(toId(row._id)),
  );
  const [questionCounts, supportLocks] = wantsAll
    ? await Promise.all([
        settle(
          "practice_questions",
          loadPracticeQuestionCounts({
            schoolId: req.schoolId,
            practices: openPractices,
          }),
          new Map(),
        ),
        settle(
          "practice_locks",
          loadSupportLocks({
            schoolId: req.schoolId,
            student,
            assignments: practiceRows,
          }),
          new Map(),
        ),
      ])
    : [new Map(), new Map()];

  // The same counts the practice page shows: a finished practice keeps the
  // result of its first full round.
  const practiceProgressOf = (row) => {
    const id = toId(row._id);
    if (practiceTypeKeyOf(row) === "assessment") return null;
    const finished = sessionSummaryOf(id);
    const stats = statsByAssignment.get(id);
    const answered = finished.isComplete
      ? finished.answered
      : Number(stats?.answered || 0) + Number(stats?.pendingReview || 0);
    return {
      isComplete: finished.isComplete,
      answered,
      correct: finished.isComplete ? finished.correct : Number(stats?.correct || 0),
      questionCount: finished.isComplete ? answered : questionCounts.get(id) || null,
    };
  };
  const supportLockOf = (row) => {
    const lock = supportLocks.get(toId(row._id));
    if (!lock?.practice) return lock || null;
    const code = practiceById.get(lock.practiceAssignmentId)?.standard?.code || row.standard?.code;
    return {
      ...lock,
      practice: { ...lock.practice, title: withoutCode(lock.practice.title, code) },
    };
  };

  const excusedIds = new Set();
  for (const row of assignmentRows) {
    const rowExcused = (row.excusedStudentIds || []).map(toId);
    if (rowExcused.includes(toId(student._id))) excusedIds.add(toId(row._id));
  }

  const items = [];

  for (const row of assignmentRows) {
    const id = toId(row._id);
    const summary = toStudentFacingSummary(
      mapAssignmentSummary(row, {
        submission: submissionByAssignment.get(id) || null,
      }),
      { studentId: student._id },
    );

    // An in-app quiz keeps one card in the hub: the class assignment carries the
    // quiz state, and the standalone practice row is skipped further down.
    const linkedQuizId = toId(row.metadata?.inAppQuiz?.standardAssignmentId);
    if (linkedQuizId) {
      const linkedQuiz = practiceById.get(linkedQuizId) || null;
      const progress = buildPracticeProgress({
        sessionType: "assessment",
        practiceConfig: linkedQuiz?.practiceConfig || {},
        assessmentConfig: linkedQuiz
          ? getAssessmentConfig(linkedQuiz)
          : { resultsVisibility: summary.inAppQuiz?.resultsVisibility },
        entry: entryByAssignment.get(linkedQuizId) || null,
        stats: statsByAssignment.get(linkedQuizId) || null,
        standard: null,
        dueDate: summary.dueDate,
        now,
      });
      items.push({
        ...summary,
        assessmentKind: ASSESSMENT_KIND.GENERAL_TEST,
        practiceConfig: {
          sessionType: "assessment",
          questionLimit: summary.inAppQuiz?.questionCount ?? null,
          resultsVisibility: summary.inAppQuiz?.resultsVisibility || "manual_release",
        },
        studentProgress: progress,
        feedType: "assessment",
      });
      continue;
    }

    const progress = buildClassAssignmentProgress({
      row,
      submission: submissionByAssignment.get(id) || null,
      grading: gradingByAssignment.get(id) || null,
      grade: gradeByAssignment.get(id) || null,
      isExcused: excusedIds.has(id),
    });
    items.push({
      ...summary,
      studentProgress: progress,
      feedType: feedTypeKeyOf({
        source: "assignment",
        assignmentTypeKey:
          row.assignmentType?.key || row.assignmentTypeKey || "",
      }),
    });
  }

  for (const row of grammarRows) {
    const linkedPracticeId = toId(row.linkedAssignment);
    const linkedPractice = practiceById.get(linkedPracticeId) || null;
    const practiceConfig =
      linkedPractice?.practiceConfig || row.practiceConfig || {};
    const sessionType = String(
      practiceConfig.sessionType || "practice",
    ).toLowerCase();
    const summary = toStudentFacingSummary(mapGrammarTestSummary(row), {
      studentId: student._id,
    });
    const progress = buildPracticeProgress({
      sessionType,
      practiceConfig,
      assessmentConfig: linkedPractice ? getAssessmentConfig(linkedPractice) : {},
      entry: entryByAssignment.get(linkedPracticeId) || null,
      stats: statsByAssignment.get(linkedPracticeId) || null,
      standard: linkedPractice?.standard || null,
      dueDate: summary.dueDate,
      now,
    });
    items.push({
      ...summary,
      standardId: toId(linkedPractice?.standard) || null,
      studentProgress: progress,
      feedType: "grammar_test",
    });
  }

  const linkedPracticeIds = new Set(
    items.map((item) => toId(item.practiceAssignmentId)).filter(Boolean),
  );

  for (const row of practiceRows) {
    const id = toId(row._id);
    if (linkedPracticeIds.has(id)) continue;
    const summary = buildPracticeFeedSummary(row);
    const sessionType = practiceTypeKeyOf(row);
    const progress = buildPracticeProgress({
      sessionType,
      practiceConfig: row.practiceConfig || {},
      assessmentConfig: getAssessmentConfig(row),
      entry: entryByAssignment.get(id) || null,
      stats: statsByAssignment.get(id) || null,
      standard: summary.standard,
      dueDate: summary.dueDate,
      now,
      isFinished: isPracticeFinished(id),
    });
    items.push({
      ...summary,
      ...(wantsAll
        ? {
            title: withoutCode(summary.title, row.standard?.code) || row.standard?.name || "Practice",
            // The teacher's due date, or else the day the practice closes.
            dueDate: row.dueDate || summary.dueDate,
            standardId: toId(row.standard) || null,
            semester: row.semester ?? null,
            opensAt: row.practiceConfig?.availability?.startAt || null,
            practiceProgress: practiceProgressOf(row),
            supportLock: supportLockOf(row),
          }
        : {}),
      studentProgress: progress,
      feedType: feedTypeKeyOf({ source: "practice", sessionType }),
    });
  }

  for (const row of writingRows) {
    const project = writingProjectByAssignment.get(toId(row._id)) || null;
    items.push({
      ...buildWritingFeedSummary(row, project),
      studentProgress: buildWritingProgress(project),
      feedType: "writing",
    });
  }

  // Subject choices come from the student's own feed so the filter never asks
  // for a subject the student has no assignments in.
  const subjectFacets = [];
  const seenSubjectIds = new Set();
  for (const item of items) {
    const subjectId = toId(item.subject?.id);
    if (!subjectId || seenSubjectIds.has(subjectId)) continue;
    seenSubjectIds.add(subjectId);
    subjectFacets.push({ id: subjectId, name: item.subject?.name || "" });
  }
  subjectFacets.sort((a, b) => a.name.localeCompare(b.name));

  // The category filter mirrors the gradebook, so students pick "Homework"
  // rather than a technical assessment type.
  const categoryCounts = new Map();
  for (const item of items) {
    const key = normalizeGradebookCategoryKey(item.gradebookCategory);
    if (!key) continue;
    categoryCounts.set(key, (categoryCounts.get(key) || 0) + 1);
  }
  const configuredCategories = await getCategories(
    req.schoolId,
    academicYear,
  ).catch(() => []);
  const categoryFacets = configuredCategories.map((row) => {
    const key = normalizeGradebookCategoryKey(row.key);
    return {
      key,
      label: row.label || key,
      labelAr: row.labelAr || "",
      color: row.color || "",
      count: categoryCounts.get(key) || 0,
    };
  });

  const filtered = items
    .filter((item) => {
      if (typeFilter && item.feedType !== typeFilter) return false;
      if (
        categoryFilter &&
        normalizeGradebookCategoryKey(item.gradebookCategory) !== categoryFilter
      )
        return false;
      if (
        stateFilter &&
        !matchesFeedState(
          { state: item.studentProgress?.state, dueDate: item.dueDate },
          stateFilter,
          now,
        )
      )
        return false;
      if (subjectFilter && toId(item.subject?.id) !== subjectFilter)
        return false;
      if (searchTerm) {
        const searchText =
          item.searchText ||
          buildFeedSearchText({ ...item, standard: item.standard });
        if (!searchText.includes(searchTerm)) return false;
      }
      return true;
    })
    .sort((a, b) => compareFeedItems(a, b, sort));

  const { items: pageItems, pagination } = paginateFeedItems(
    filtered,
    page,
    wantsAll ? Math.max(filtered.length, 1) : limit,
  );

  res.json({
    success: true,
    data: {
      items: wantsAll ? pageItems.map(toWorkListItem) : pageItems,
      pagination,
      sourceErrors,
      facets: { subjects: subjectFacets, categories: categoryFacets },
      academicYear,
      semester,
      ...(wantsAll ? { view: "all" } : {}),
    },
  });
});

const assignmentClassIdOf = (assignment) =>
  toId(assignment?.class?._id || assignment?.class);

const isStudentTargetedByAssignment = (student, assignment) => {
  const studentId = toId(student?._id);
  if (!studentId) return false;

  const explicitlyListed = (assignment?.studentIds || []).some(
    (id) => toId(id) === studentId,
  );
  if (explicitlyListed) return true;
  if ((assignment?.scope || "class") !== "class") return false;

  const studentClassId = toId(
    student?.currentClass?._id || student?.currentClass,
  );
  return (
    Boolean(studentClassId) &&
    studentClassId === assignmentClassIdOf(assignment)
  );
};

// The student or linked children allowed to open an assignment. Shared by the
// detail card and the per-question results, so both answer the same way.
const resolveAssignmentViewers = async (req, assignment) => {
  // Drafts and archived work must stay invisible to students and parents even
  // when someone guesses or reuses a direct link. Same neutral 404 as a missing
  // row so the response never confirms the assignment exists.
  if (!assignment || !["published", "closed"].includes(assignment.status)) {
    return { status: 404, message: "Assignment not found" };
  }

  if (req.user.role === "parent") {
    const linked = await getParentLinkedStudents({
      schoolId: req.schoolId,
      parentUser: req.user,
      academicYear: assignment.academicYear,
    });
    const students = linked.filter((student) =>
      isStudentTargetedByAssignment(student, assignment),
    );
    return students.length > 0
      ? { students }
      : { status: 403, message: "Not authorized to view this assignment" };
  }

  const student = await Student.findOne({
    user: req.user._id,
    school: req.schoolId,
    academicYear: assignment.academicYear,
    status: "active",
  })
    .select("_id firstName lastName currentClass")
    .lean();
  if (!student) return { status: 404, message: "Student profile not found" };
  return isStudentTargetedByAssignment(student, assignment)
    ? { students: [student] }
    : { status: 403, message: "Not authorized to view this assignment" };
};

// One detail card shared by the student portal and the emailed parent link.
export const getAssignmentDetail = asyncHandler(async (req, res) => {
  const assignment = await Assignment.findOne({
    _id: toId(req.params.id),
    school: req.schoolId,
  })
    .populate("assignmentType", "key name")
    .populate("class", "name grade section")
    .populate("subject", "name code")
    .populate("teacher", "firstName lastName")
    .populate("lessonPlanIds", "title date")
    .lean();

  if (!assignment) {
    return res
      .status(404)
      .json({ success: false, message: "Assignment not found" });
  }

  const isParent = req.user.role === "parent";
  const viewers = await resolveAssignmentViewers(req, assignment);
  if (!viewers.students) {
    return res
      .status(viewers.status)
      .json({ success: false, message: viewers.message });
  }
  const { students } = viewers;

  const studentIds = students.map((student) => student._id);
  const [submissions, grades, classroomLink, gradings] = await Promise.all([
    hasGoogleForm(assignment)
      ? GoogleFormSubmission.find({
          school: req.schoolId,
          assignment: assignment._id,
          student: { $in: studentIds },
        })
          .select("student status submittedAt")
          .lean()
      : [],
    Grade.find({
      school: req.schoolId,
      assignment: assignment._id,
      student: { $in: studentIds },
    })
      .sort({ date: -1, createdAt: -1 })
      .select("student marks maxMarks remarks date gradingSource")
      .lean(),
    AssignmentClassroomLink.findOne({
      school: req.schoolId,
      assignment: assignment._id,
      syncState: "published",
    })
      .select("alternateLink syncState courseId")
      .lean(),
    hasGoogleForm(assignment)
      ? GoogleFormGrading.find({
          school: req.schoolId,
          assignment: assignment._id,
          student: { $in: studentIds },
        })
          .select("student status")
          .lean()
      : [],
  ]);

  const submissionByStudent = new Map(
    submissions.map((row) => [toId(row.student), row]),
  );
  const gradingByStudent = new Map(
    gradings.map((row) => [toId(row.student), row]),
  );
  const gradeByStudent = new Map();
  for (const grade of grades) {
    const key = toId(grade.student);
    if (!gradeByStudent.has(key)) gradeByStudent.set(key, grade);
  }

  const excusedIds = new Set(
    (assignment.excusedStudentIds || []).map((id) => toId(id)),
  );
  const studentItems = students.map((student) => {
    const key = toId(student._id);
    const submission = submissionByStudent.get(key) || null;
    const grading = gradingByStudent.get(key) || null;
    let grade = gradeByStudent.get(key) || null;

    // A changed Google response invalidates the earlier review. A grade that
    // came from that superseded response must not keep displaying as if it
    // described the new answers; teacher-entered grades are unaffected.
    const gradeFromSupersededResponse =
      grading?.status === "stale" &&
      grade &&
      ["google_forms", "google_forms_review"].includes(grade.gradingSource);
    if (gradeFromSupersededResponse) {
      grade = null;
    }

    let resultState = null;
    if (hasGoogleForm(assignment)) {
      resultState = googleFormResultState({ submission, grading, grade });
    }

    return {
      id: key,
      name: `${student.firstName || ""} ${student.lastName || ""}`.trim(),
      excused: excusedIds.has(key),
      resultState,
      submission: submission
        ? {
            status: submission.status || "",
            submittedAt: submission.submittedAt || null,
          }
        : null,
      grade: grade
        ? {
            marks: Number(grade.marks ?? 0),
            maxMarks: Number(grade.maxMarks ?? assignment.maxMarks ?? 0),
            remarks: grade.remarks || "",
            gradedAt: grade.date || null,
          }
        : null,
    };
  });

  const summary = toStudentFacingSummary(
    mapAssignmentSummary(assignment, {
      submission: studentItems.length === 1 ? studentItems[0].submission : null,
    }),
    { studentId: studentItems.length === 1 ? studentItems[0].id : null },
  );

  // Parents follow emailed links from a read-only portal; they must never be
  // able to submit the quiz on the student's behalf.
  if (isParent && summary.googleForm) {
    summary.googleForm = { ...summary.googleForm, responderUri: "" };
  }

  const attachments = [];
  for (const attachment of summary.attachments) {
    let url = attachment.url || "";
    if (!url && attachment.storageKey) {
      try {
        url = await getSignedUrl(attachment.storageKey);
      } catch {
        url = "";
      }
    }
    attachments.push({ ...attachment, url });
  }

  // One student sees their own result state; parents with several children read
  // each child's state from `students[]` instead of a single ambiguous banner.
  const primaryItem = studentItems.length === 1 ? studentItems[0] : null;
  const primarySubmission = primaryItem
    ? submissionByStudent.get(primaryItem.id) || null
    : null;
  const primaryGrading = primaryItem
    ? gradingByStudent.get(primaryItem.id) || null
    : null;
  let resultAvailability = primaryItem
    ? {
        state: primaryItem.resultState,
        isReleased: Boolean(primaryItem.grade),
        releasedAt: primaryItem.grade?.gradedAt || null,
        submittedAt: primaryItem.submission?.submittedAt || null,
        dueDate: assignment.dueDate || null,
        isClosed: ["closed", "archived"].includes(assignment.status),
        allowLateSubmission: assignment.allowLateSubmission === true,
      }
    : null;

  // An in-app quiz grades through the practice engine, so its state comes from
  // the student's StandardsGradebookEntry rather than a Grade row.
  const inAppQuizId = toId(assignment.metadata?.inAppQuiz?.standardAssignmentId);
  if (inAppQuizId && studentItems.length === 1) {
    const entry = await StandardsGradebookEntry.findOne({
      school: req.schoolId,
      student: studentItems[0].id,
      assignment: inAppQuizId,
    })
      .select(
        "status score maxScore totalAnswered submittedAt releasedAt metadata.pendingReviewCount",
      )
      .lean();
    const visible = isAssessmentResultVisible(
      {
        resultsVisibility:
          assignment.metadata?.inAppQuiz?.resultsVisibility || "manual_release",
        resultsReleaseAt: entry?.releasedAt || null,
      },
      entry,
      new Date(),
    );
    let quizState = "not_started";
    if (entry?.status === "released" || (entry && visible)) quizState = "released";
    else if (entry?.status === "submitted") quizState = "awaiting_release";
    else if (entry?.status === "in_progress") quizState = "in_progress";
    resultAvailability = {
      state: quizState,
      isReleased: visible,
      releasedAt: entry?.releasedAt || null,
      submittedAt: entry?.submittedAt || null,
      dueDate: assignment.dueDate || null,
      isClosed: ["closed", "archived"].includes(assignment.status),
      allowLateSubmission: false,
      score: visible ? (entry?.score ?? null) : null,
      maxScore: visible ? (entry?.maxScore ?? null) : null,
      quizId: inAppQuizId,
    };
  }
  const googleFormSync = hasGoogleForm(assignment)
    ? {
        status:
          primaryGrading?.status || (primarySubmission ? "synced" : "awaiting"),
        lastSyncedAt: primarySubmission?.submittedAt || null,
      }
    : null;

  res.json({
    success: true,
    data: {
      ...summary,
      attachments,
      resultAvailability,
      googleFormSync,
      teacher: assignment.teacher
        ? `${assignment.teacher.firstName || ""} ${assignment.teacher.lastName || ""}`.trim()
        : "",
      classroom: classroomLink?.alternateLink
        ? {
            url: classroomLink.alternateLink,
            courseId: classroomLink.courseId || "",
          }
        : null,
      students: studentItems,
    },
  });
});

/**
 * One student's marked Google Form answers, for the student or a linked parent.
 * Available only once the work is graded, the same moment the detail card shows
 * the grade.
 */
export const getMyGoogleFormResult = asyncHandler(async (req, res) => {
  const assignment = await Assignment.findOne({
    _id: toId(req.params.id),
    school: req.schoolId,
  }).lean();
  const viewers = await resolveAssignmentViewers(req, assignment);
  if (!viewers.students) {
    return res
      .status(viewers.status)
      .json({ success: false, message: viewers.message });
  }
  if (!hasGoogleForm(assignment)) {
    return res
      .status(400)
      .json({ success: false, message: "This assignment has no Google Form." });
  }

  const requestedId = toId(req.query?.studentId);
  const student = requestedId
    ? viewers.students.find((row) => toId(row._id) === requestedId)
    : viewers.students.length === 1
      ? viewers.students[0]
      : null;
  if (!student) {
    return res.status(403).json({
      success: false,
      message: "Not authorized to view this result",
    });
  }

  const own = {
    school: req.schoolId,
    assignment: assignment._id,
    student: student._id,
  };
  const [submission, grading, grade] = await Promise.all([
    GoogleFormSubmission.findOne(own).select("submittedAt answers").lean(),
    GoogleFormGrading.findOne(own)
      .select(
        "status questions.questionId questions.approvedScore questions.approvedFeedback",
      )
      .lean(),
    Grade.findOne(own).select("_id").lean(),
  ]);
  if (googleFormResultState({ submission, grading, grade }) !== "graded") {
    return res.status(403).json({
      success: false,
      code: "RESULTS_NOT_RELEASED",
      message: "Results not yet released",
    });
  }

  return res.json({
    success: true,
    data: buildStudentFormResult({ assignment, submission, grading }),
  });
});

export const createAssignment = asyncHandler(async (req, res) => {
  await ensureDefaultAssignmentTypes(req.schoolId, req.user._id);

  const body = req.body || {};
  const classId = toId(body.classId || body.class);
  const subjectId = toId(body.subjectId || body.subject);
  const assignmentTypeId = toId(body.assignmentTypeId || body.assignmentType);
  const assignmentTypeKey = String(body.assignmentTypeKey || "")
    .trim()
    .toLowerCase();
  const title = String(body.title || "").trim();
  const dueDate = parseDate(body.dueDate, null);
  if (
    !classId ||
    !subjectId ||
    !title ||
    (!assignmentTypeId && !assignmentTypeKey)
  ) {
    return res.status(400).json({
      success: false,
      message:
        "classId, subjectId, assignmentTypeId/assignmentTypeKey, and title are required",
    });
  }
  if (body.dueDate !== undefined && body.dueDate !== null && !dueDate) {
    return res.status(400).json({ success: false, message: "Invalid dueDate" });
  }

  const classDoc = await Class.findOne({ _id: classId, school: req.schoolId });
  if (!classDoc) {
    return res.status(400).json({
      success: false,
      message:
        "Selected class was not found in this school. Refresh the class list and try again.",
    });
  }
  const academicYear = classDoc.academicYear;
  const subjectExistsInClass = (classDoc.subjects || []).some(
    (entry) => toId(entry.subject) === subjectId,
  );
  if (!subjectExistsInClass) {
    return res.status(400).json({
      success: false,
      message: "Selected subject is not assigned to the selected class",
    });
  }

  const type = await resolveAssignmentType({
    schoolId: req.schoolId,
    assignmentTypeId,
    assignmentTypeKey,
  });
  if (!type) {
    return res.status(400).json({
      success: false,
      message: "Assignment type not found or inactive",
    });
  }

  let metadata = body.metadata ?? null;
  if (typeof metadata === "string") {
    try {
      metadata = JSON.parse(metadata);
    } catch {
      return res
        .status(400)
        .json({ success: false, message: "metadata must be valid JSON." });
    }
  }
  const createGoogleForm =
    parseBoolean(body.createGoogleForm, false) ||
    type.key === "google_form" ||
    Boolean(metadata?.googleForm);
  if (createGoogleForm) {
    if (!isGoogleFormsEnabledForSchool(req.schoolId)) {
      return res.status(403).json({
        success: false,
        message: "Google Forms is not enabled for this school.",
      });
    }
    try {
      const questions = validateGoogleFormQuestions(
        metadata?.googleForm?.questions,
        { requireRubric: false },
      );
      metadata = {
        ...(metadata || {}),
        googleForm: { questions },
      };
    } catch (error) {
      return res.status(400).json({ success: false, message: error.message });
    }
  }

  // In-app delivery: the teacher's own question set is the quiz. It is
  // validated now (fail fast) and turned into a linked General test on publish.
  const rawInAppQuestions = metadata?.inAppQuiz?.questions;
  const wantsInAppQuiz =
    Array.isArray(rawInAppQuestions) && rawInAppQuestions.length > 0;
  let sanitizedInAppQuestions = null;
  if (wantsInAppQuiz) {
    if (createGoogleForm) {
      return res.status(400).json({
        success: false,
        message:
          "Choose either an in-app quiz or a Google Form for this assignment, not both.",
      });
    }
    const { questions, error } = sanitizeInAppQuizQuestions(rawInAppQuestions);
    if (error) {
      return res.status(400).json({ success: false, message: error });
    }
    sanitizedInAppQuestions = questions;
    metadata = {
      ...(metadata || {}),
      inAppQuiz: {
        ...metadata.inAppQuiz,
        questions,
        questionCount: questions.length,
        gradebookCategory:
          metadata.inAppQuiz.gradebookCategory || type.gradebookCategory || "",
        resultsVisibility: resolveInAppQuizResultsVisibility(
          metadata.inAppQuiz.resultsVisibility,
        ),
      },
    };
  }

  let teacherId = toId(body.teacherId);
  if (req.user.role === "teacher") {
    const teacher = await resolveTeacherProfile(req);
    if (!teacher) {
      return res
        .status(403)
        .json({ success: false, message: "Teacher profile not found" });
    }
    const authorized = await isTeacherAuthorizedForClassSubject(
      teacher._id,
      classId,
      subjectId,
    );
    if (!authorized) {
      return res.status(403).json({
        success: false,
        message: "You are not authorized for this class and subject",
      });
    }
    teacherId = toId(teacher._id);
  } else if (!teacherId) {
    const subjectTeacherEntry = (classDoc.subjects || []).find(
      (entry) => toId(entry.subject) === subjectId && entry.teacher,
    );
    teacherId = toId(subjectTeacherEntry?.teacher || classDoc.classTeacher);
  }
  if (!teacherId) {
    return res
      .status(400)
      .json({ success: false, message: "teacherId could not be resolved" });
  }
  if (req.user.role !== "teacher") {
    const teacher = await Teacher.findOne({
      _id: teacherId,
      school: req.schoolId,
      isActive: true,
    })
      .select("_id")
      .lean();
    if (!teacher)
      return res.status(400).json({
        success: false,
        message: "Provided teacherId is invalid for this school",
      });

    const authorized = await isTeacherAuthorizedForClassSubject(
      teacher._id,
      classId,
      subjectId,
    );
    if (!authorized) {
      return res.status(400).json({
        success: false,
        message:
          "Resolved/provided teacher is not assigned to this class and subject",
      });
    }
  }

  const requestedStudentIds = toArray(body.studentIds);
  if (
    createGoogleForm &&
    ["selected_students", "selected"].includes(
      String(body.scope || "")
        .trim()
        .toLowerCase(),
    ) &&
    requestedStudentIds.length === 0
  ) {
    return res.status(400).json({
      success: false,
      message: "Select at least one student for this Google Form quiz.",
    });
  }
  const scope = normalizeScope(body.scope, requestedStudentIds);
  const validSelectedStudentIds =
    scope === "selected_students"
      ? await Student.find({
          school: req.schoolId,
          _id: { $in: requestedStudentIds },
          currentClass: classId,
          academicYear,
          status: "active",
        }).distinct("_id")
      : [];
  if (
    scope === "selected_students" &&
    validSelectedStudentIds.length !== requestedStudentIds.length
  ) {
    return res.status(400).json({
      success: false,
      message:
        "One or more selected students are invalid for this class and academic year",
    });
  }

  const normalizedLessonPlanIds = await validateGradeLessonPlanLinks({
    lessonPlanIds: toArray(body.lessonPlanIds),
    schoolId: req.schoolId,
    classId,
    subjectId,
    user: req.user,
  });

  const validatedLinks = validateLinks(
    typeof body.links === "string"
      ? JSON.parse(body.links || "[]")
      : body.links,
  );

  const publishNow =
    parseBoolean(body.publishNow, false) ||
    String(body.status || "")
      .trim()
      .toLowerCase() === "published";
  const notifyAudience = parseNotifyAudience(body.notifyAudience, "both");
  const isGraded = type.key !== "lesson_summary";
  const assignment = await Assignment.create({
    school: req.schoolId,
    academicYear,
    class: classId,
    subject: subjectId,
    teacher: teacherId,
    assignmentType: type._id,
    assignmentTypeKey: type.key,
    assignmentTypeName: type.name,
    title,
    summary: String(body.summary || "")
      .trim()
      .slice(0, 500),
    instructions: String(body.instructions || "").trim(),
    assignedDate: parseDate(body.assignedDate, new Date()),
    dueDate,
    status:
      publishNow && !createGoogleForm && !sanitizedInAppQuestions
        ? "published"
        : "draft",
    scope,
    studentIds: scope === "selected_students" ? validSelectedStudentIds : [],
    lessonPlanIds: normalizedLessonPlanIds ?? [],
    links: validatedLinks,
    attachments: [],
    maxMarks: isGraded
      ? sanitizedInAppQuestions
        ? sanitizedInAppQuestions.length
        : parsePositiveNumber(
            body.maxMarks,
            Number(type.defaults?.maxMarks || 10),
          )
      : 0,
    isGraded,
    allowLateSubmission:
      body.allowLateSubmission === undefined
        ? type.defaults?.allowLateSubmission === true
        : parseBoolean(body.allowLateSubmission, false),
    notifyOnAssign:
      body.notifyOnAssign === undefined
        ? type.defaults?.notifyOnAssign !== false
        : parseBoolean(body.notifyOnAssign, true),
    notifyAudience,
    notifyOnGrade: !isGraded
      ? false
      : body.notifyOnGrade === undefined
        ? type.defaults?.notifyOnGrade !== false
        : parseBoolean(body.notifyOnGrade, true),
    publishedAt:
      publishNow && !createGoogleForm && !sanitizedInAppQuestions
        ? new Date()
        : null,
    publishedBy:
      publishNow && !createGoogleForm && !sanitizedInAppQuestions
        ? req.user._id
        : null,
    metadata,
  });

  if (publishNow && createGoogleForm) {
    try {
      const form = await createGoogleQuiz({
        assignment,
        actorId: req.user._id,
        schoolId: req.schoolId,
        questions: metadata.googleForm.questions,
      });
      assignment.metadata = { googleForm: { ...metadata.googleForm, ...form } };
      assignment.status = "published";
      assignment.publishedAt = new Date();
      assignment.publishedBy = req.user._id;
      await assignment.save();
    } catch (error) {
      logger.error("Google Form quiz creation failed", {
        assignmentId: String(assignment._id),
        code: error?.code,
        message: error?.message,
      });
      const status =
        error?.code === "INVALID_QUIZ"
          ? 400
          : ["NOT_CONNECTED", "MISSING_SCOPES", "AUTH_REVOKED"].includes(
                error?.code,
              )
            ? 403
            : 502;
      return res.status(status).json({
        success: false,
        message:
          error?.code === "INVALID_QUIZ"
            ? error.message
            : error?.code === "NOT_CONNECTED"
              ? "Connect Google Forms before publishing this assignment."
              : "The assignment was saved as a draft, but Google Form creation failed. Check the Google Forms connection and configuration, then publish the draft.",
        code: error?.code || "GOOGLE_FORMS_CREATE_FAILED",
      });
    }
  }

  if (publishNow && sanitizedInAppQuestions) {
    try {
      const quiz = await materializeInAppQuiz({
        assignment,
        schoolId: req.schoolId,
        actorUserId: req.user._id,
      });
      assignment.metadata = {
        ...assignment.metadata,
        inAppQuiz: { ...assignment.metadata.inAppQuiz, ...quiz },
      };
      assignment.status = "published";
      assignment.publishedAt = new Date();
      assignment.publishedBy = req.user._id;
      await assignment.save();
    } catch (error) {
      logger.error("In-app quiz creation failed", {
        assignmentId: String(assignment._id),
        code: error?.code,
        message: error?.message,
      });
      const failureStatus = error instanceof InAppQuizError ? error.status : 502;
      return res.status(failureStatus).json({
        success: false,
        message:
          error instanceof InAppQuizError
            ? error.message
            : "The assignment was saved as a draft, but the in-app quiz could not be created. Publish the draft to try again.",
        code: error?.code || "IN_APP_QUIZ_CREATE_FAILED",
      });
    }
  }

  if (publishNow && assignment.notifyOnAssign !== false) {
    const students = await resolveTargetStudentsForAssignment(assignment);
    await sendAssignPostedNotifications({
      assignment,
      students,
      createdBy: req.user._id,
      audience: assignment.notifyAudience,
    });
  }

  // Upload attachment files after assignment creation so we have the ID for storage paths
  const files = Array.isArray(req.files) ? req.files : [];
  if (files.length > 0) {
    const uploadedAttachments = await uploadAttachmentFiles(
      files,
      req.schoolId,
      assignment._id,
    );
    assignment.attachments = uploadedAttachments;
    await assignment.save();
  }

  const populated = await Assignment.findById(assignment._id)
    .populate("assignmentType", "key name")
    .populate("class", "name grade section")
    .populate("subject", "name code")
    .populate("lessonPlanIds", "title date")
    .lean();

  const classroom = await runClassroomSync(
    req,
    assignment,
    parseBoolean(body.classroomPublish, false),
  );

  res.status(201).json({
    success: true,
    data: {
      assignment: mapAssignmentSummary(populated, { includeAnswerKey: true }),
      ...(classroom ? { classroom } : {}),
    },
  });
});

export const publishAssignment = asyncHandler(async (req, res) => {
  const assignment = await Assignment.findOne({
    _id: req.params.id,
    school: req.schoolId,
  });
  if (!assignment)
    return res
      .status(404)
      .json({ success: false, message: "Assignment not found" });
  const canAccess = await verifyTeacherCanAccessAssignment(req, assignment);
  if (!canAccess)
    return res.status(403).json({
      success: false,
      message: "Not authorized to publish this assignment",
    });
  if (assignment.status === "archived") {
    return res.status(400).json({
      success: false,
      message: "Archived assignments cannot be published",
    });
  }

  if (hasGoogleForm(assignment) && !assignment.metadata?.googleForm?.formId) {
    try {
      if (!isGoogleFormsEnabledForSchool(req.schoolId)) {
        return res.status(403).json({
          success: false,
          message: "Google Forms is not enabled for this school.",
        });
      }
      const form = await createGoogleQuiz({
        assignment,
        actorId: req.user._id,
        schoolId: req.schoolId,
        questions: assignment.metadata?.googleForm?.questions,
      });
      assignment.metadata = {
        ...(assignment.metadata || {}),
        googleForm: { ...assignment.metadata?.googleForm, ...form },
      };
    } catch (error) {
      logger.error("Google Form quiz publish failed", {
        assignmentId: String(assignment._id),
        code: error?.code,
        message: error?.message,
      });
      const status =
        error?.code === "INVALID_QUIZ"
          ? 400
          : ["NOT_CONNECTED", "MISSING_SCOPES", "AUTH_REVOKED"].includes(
                error?.code,
              )
            ? 403
            : 502;
      return res.status(status).json({
        success: false,
        message:
          error?.code === "INVALID_QUIZ"
            ? error.message
            : error?.code === "NOT_CONNECTED"
              ? "Connect Google Forms before publishing this assignment."
              : "Google Form creation failed. The assignment remains a draft.",
        code: error?.code || "GOOGLE_FORMS_CREATE_FAILED",
      });
    }
  }

  if (
    assignment.metadata?.inAppQuiz?.questions?.length > 0 &&
    !assignment.metadata?.inAppQuiz?.standardAssignmentId
  ) {
    try {
      const quiz = await materializeInAppQuiz({
        assignment,
        schoolId: req.schoolId,
        actorUserId: req.user._id,
      });
      assignment.metadata = {
        ...assignment.metadata,
        inAppQuiz: { ...assignment.metadata.inAppQuiz, ...quiz },
      };
    } catch (error) {
      logger.error("In-app quiz publish failed", {
        assignmentId: String(assignment._id),
        code: error?.code,
        message: error?.message,
      });
      const failureStatus = error instanceof InAppQuizError ? error.status : 502;
      return res.status(failureStatus).json({
        success: false,
        message:
          error instanceof InAppQuizError
            ? error.message
            : "The in-app quiz could not be created. The assignment remains a draft.",
        code: error?.code || "IN_APP_QUIZ_CREATE_FAILED",
      });
    }
  }

  assignment.status = "published";
  assignment.notifyOnAssign =
    req.body?.notifyOnAssign === undefined
      ? assignment.notifyOnAssign !== false
      : parseBoolean(req.body.notifyOnAssign, true);
  assignment.notifyAudience =
    req.body?.notifyAudience === undefined
      ? parseNotifyAudience(assignment.notifyAudience, "both")
      : parseNotifyAudience(req.body.notifyAudience, assignment.notifyAudience);
  assignment.publishedAt = new Date();
  assignment.publishedBy = req.user._id;
  await assignment.save();

  if (assignment.notifyOnAssign !== false) {
    const students = await resolveTargetStudentsForAssignment(assignment);
    await sendAssignPostedNotifications({
      assignment,
      students,
      createdBy: req.user._id,
      audience: assignment.notifyAudience,
    });
  }

  // Promotes an existing Classroom draft, or posts now when the teacher opted in.
  const classroom = await runClassroomSync(
    req,
    assignment,
    parseBoolean(req.body?.classroomPublish, false),
  );

  res.json({
    success: true,
    data: {
      assignment: mapAssignmentSummary(assignment, { includeAnswerKey: true }),
      ...(classroom ? { classroom } : {}),
    },
  });
});

/* ── Send reminder to parents ── */
export const sendAssignmentReminder = asyncHandler(async (req, res) => {
  const assignment = await Assignment.findOne({
    _id: req.params.id,
    school: req.schoolId,
  });
  if (!assignment)
    return res
      .status(404)
      .json({ success: false, message: "Assignment not found" });

  if (assignment.status !== "published") {
    return res.status(400).json({
      success: false,
      message: "Can only send reminders for published assignments",
    });
  }

  const canAccess = await verifyTeacherCanAccessAssignment(req, assignment);
  if (!canAccess)
    return res.status(403).json({ success: false, message: "Not authorized" });

  const audience = ["students", "parents", "both"].includes(req.body?.audience)
    ? req.body.audience
    : "both";
  const students = await resolveTargetStudentsForAssignment(assignment);
  if (students.length === 0) {
    return res.status(400).json({
      success: false,
      message: "No students found for this assignment",
    });
  }

  const excusedStudentIds = new Set(
    (Array.isArray(assignment.excusedStudentIds)
      ? assignment.excusedStudentIds
      : []
    ).map(toId),
  );
  const gradedStudentIds = new Set(
    (
      await Grade.find({
        school: req.schoolId,
        assignment: assignment._id,
        student: { $in: students.map((student) => student._id) },
      })
        .select("student")
        .lean()
    ).map((grade) => toId(grade.student)),
  );
  const gradedStudentCount = students.filter((student) =>
    gradedStudentIds.has(toId(student._id)),
  ).length;
  const ungradedStudents = students.filter((student) => {
    const studentId = toId(student._id);
    return (
      !gradedStudentIds.has(studentId) && !excusedStudentIds.has(studentId)
    );
  });
  if (ungradedStudents.length === 0) {
    return res.status(409).json({
      success: false,
      message:
        "All students have already been graded or excused for this assignment. No reminders were sent.",
    });
  }

  const sendToParents = audience === "parents" || audience === "both";
  const sendToStudents = audience === "students" || audience === "both";

  // Generate one reminder per student (personalized with name) and send to selected audience
  const results = await Promise.allSettled(
    ungradedStudents.map(async (student) => {
      try {
        const { subject, body, studentBody } = generateAssignmentReminder({
          assignment,
          studentName:
            [student.firstName, student.lastName].filter(Boolean).join(" ") ||
            "Student",
        });
        const promises = [];
        if (sendToParents) {
          promises.push(
            notificationService.sendAssignmentReminderNotification({
              studentId: student._id,
              assignment,
              subject,
              reminderText: body,
              createdBy: req.user._id,
            }),
          );
        }
        if (sendToStudents) {
          promises.push(
            notificationService.sendStudentAssignmentReminderNotification({
              studentId: student._id,
              assignment,
              subject,
              reminderText: studentBody,
              createdBy: req.user._id,
            }),
          );
        }
        return Promise.all(promises);
      } catch (err) {
        logger.error("assignment_reminder_student_failed", {
          studentId: String(student._id),
          assignmentId: String(assignment._id),
          error: err?.message || String(err),
        });
        throw err;
      }
    }),
  );

  const sent = results.filter((r) => r.status === "fulfilled").length;
  const failed = results.filter((r) => r.status === "rejected");
  if (failed.length > 0) {
    logger.error("assignment_reminders_summary", {
      assignmentId: String(assignment._id),
      total: ungradedStudents.length,
      sent,
      failed: failed.length,
      reasons: failed
        .map((r) => r.reason?.message || String(r.reason))
        .slice(0, 5),
    });
  }
  res.json({
    success: true,
    data: {
      studentCount: ungradedStudents.length,
      gradedStudentCount,
      remindersSent: sent,
      audience,
    },
  });
});

export const getAssignmentGradebook = asyncHandler(async (req, res) => {
  const assignment = await Assignment.findOne({
    _id: req.params.id,
    school: req.schoolId,
  })
    .populate("assignmentType", "key name")
    .populate("class", "name grade section")
    .populate("subject", "name code")
    .populate("lessonPlanIds", "title date")
    .lean();
  if (!assignment)
    return res
      .status(404)
      .json({ success: false, message: "Assignment not found" });

  const canAccess = await verifyTeacherCanAccessAssignment(req, assignment);
  if (!canAccess)
    return res.status(403).json({
      success: false,
      message: "Not authorized to view this assignment",
    });

  const students = await resolveTargetStudentsForAssignment(assignment);
  const inAppQuizId = toId(
    assignment.metadata?.inAppQuiz?.standardAssignmentId,
  );
  const [grades, inAppQuizEntries, inAppQuizGrades] = await Promise.all([
    Grade.find({
      school: req.schoolId,
      assignment: assignment._id,
      student: { $in: students.map((student) => student._id) },
    })
      .select("_id student marks maxMarks remarks notes updatedAt")
      .lean(),
    inAppQuizId
      ? StandardsGradebookEntry.find({
          school: req.schoolId,
          assignment: inAppQuizId,
          student: { $in: students.map((student) => student._id) },
        })
          .select(
            "student status score maxScore submittedAt releasedAt metadata.pendingReviewCount",
          )
          .lean()
      : [],
    inAppQuizId
      ? findInAppQuizGradeRows({
          schoolId: req.schoolId,
          quizId: inAppQuizId,
          studentIds: students.map((student) => student._id),
        })
      : [],
  ]);

  const gradeMap = new Map(grades.map((grade) => [toId(grade.student), grade]));
  const inAppQuizMap = new Map(
    inAppQuizEntries.map((entry) => [toId(entry.student), entry]),
  );
  const inAppQuizGradeMap = new Map(
    inAppQuizGrades.map((grade) => [toId(grade.student), grade]),
  );
  const excusedStudentIds = new Set(
    (Array.isArray(assignment.excusedStudentIds)
      ? assignment.excusedStudentIds
      : []
    ).map(toId),
  );
  res.json({
    success: true,
    data: {
      assignment: mapAssignmentSummary(assignment),
      isGraded: assignment.isGraded !== false,
      rows: students.map((student) => {
        const studentId = toId(student._id);
        const inAppQuizResult = inAppQuizMap.get(studentId) || null;
        const inAppQuizGrade = inAppQuizGradeMap.get(studentId) || null;
        const pendingReviewCount = Number(
          inAppQuizResult?.metadata?.pendingReviewCount || 0,
        );
        const hasSubmittedQuizResult = ["submitted", "released"].includes(
          inAppQuizResult?.status,
        );
        const grade =
          gradeMap.get(studentId) ||
          (inAppQuizResult && hasSubmittedQuizResult
            ? {
                marks:
                  pendingReviewCount > 0
                    ? null
                    : Number(inAppQuizResult.score ?? 0),
                maxMarks: Number(inAppQuizResult.maxScore ?? assignment.maxMarks),
                remarks: inAppQuizGrade?.remarks || "",
                updatedAt:
                  inAppQuizResult.releasedAt ||
                  inAppQuizResult.submittedAt ||
                  null,
              }
            : null);
        return {
          student: {
            id: studentId,
            studentId: student.studentId || "",
            firstName: student.firstName || "",
            lastName: student.lastName || "",
            arabicName: student.arabicName || "",
            fullName:
              `${student.firstName || ""} ${student.lastName || ""}`.trim(),
          },
          grade,
          assessmentResult: inAppQuizResult
            ? {
                status: inAppQuizResult.status,
                submittedAt: inAppQuizResult.submittedAt || null,
                releasedAt: inAppQuizResult.releasedAt || null,
                pendingReviewCount,
                // Remarks live on the quiz's own gradebook row, which exists
                // only once the score has reached the gradebook.
                canAddRemarks: Boolean(inAppQuizGrade),
              }
            : null,
          excused: excusedStudentIds.has(studentId) && !grade,
        };
      }),
    },
  });
});

export const getAssignmentQuizResults = asyncHandler(async (req, res) => {
  const assignment = await Assignment.findOne({
    _id: req.params.id,
    school: req.schoolId,
  }).lean();
  if (!assignment) {
    return res.status(404).json({ success: false, message: "Assignment not found" });
  }
  const canAccess = await verifyTeacherCanAccessAssignment(req, assignment);
  if (!canAccess) {
    return res.status(403).json({
      success: false,
      message: "Not authorized to view this assignment",
    });
  }

  const quizId = toId(assignment.metadata?.inAppQuiz?.standardAssignmentId);
  const formId = toId(assignment.metadata?.googleForm?.formId);
  if (!quizId && !formId) {
    return res.status(400).json({
      success: false,
      message: "This assignment has no quiz results.",
    });
  }
  const kind = quizId ? "in_app_quiz" : "google_form";
  const students = await resolveTargetStudentsForAssignment(assignment);
  const studentIds = students.map((student) => student._id);
  let questions;
  let perStudentAnswers = new Map();
  let perStudentResult = new Map();

  if (kind === "in_app_quiz") {
    questions = assignment.metadata?.inAppQuiz?.questions || [];
    const [entries, attempts] = await Promise.all([
      StandardsGradebookEntry.find({
        school: req.schoolId,
        assignment: quizId,
        student: { $in: studentIds },
      })
        .select("student session status score maxScore metadata.pendingReviewCount")
        .lean(),
      PracticeAttempt.find({
        school: req.schoolId,
        assignment: quizId,
        student: { $in: studentIds },
        status: { $in: ["answered", "pending_review"] },
      })
        .select(
          `student session questionId questionText questionType studentAnswer studentResponse ${ATTEMPT_SCORE_FIELDS}`,
        )
        .sort({ createdAt: 1 })
        .lean(),
    ]);
    perStudentResult = new Map(entries.map((entry) => [toId(entry.student), entry]));
    attempts.forEach((attempt) => {
      const studentId = toId(attempt.student);
      const entry = perStudentResult.get(studentId);
      if (entry?.session && toId(entry.session) !== toId(attempt.session)) return;
      const rows = perStudentAnswers.get(studentId) || [];
      rows.push(attempt);
      perStudentAnswers.set(studentId, rows);
    });
  } else {
    questions = assignment.metadata?.googleForm?.questions || [];
    const submissions = await listGoogleQuizSubmissions({
      assignmentId: assignment._id,
      schoolId: req.schoolId,
      assignment,
    });
    submissions.forEach((submission) => {
      perStudentResult.set(toId(submission.student?.id), submission);
    });
  }

  const data = buildQuizResults({
    kind,
    students,
    questions,
    perStudentAnswers,
    perStudentResult,
  });
  return res.json({ success: true, data });
});

/**
 * Toggle a per-student excuse for an assignment. Excused students without a
 * grade drop out of ungraded counts and reminders; grades are left untouched.
 */
export const setAssignmentStudentExcuse = asyncHandler(async (req, res) => {
  const assignment = await Assignment.findOne({
    _id: req.params.id,
    school: req.schoolId,
  });
  if (!assignment)
    return res
      .status(404)
      .json({ success: false, message: "Assignment not found" });

  const canAccess = await verifyTeacherCanAccessAssignment(req, assignment);
  if (!canAccess)
    return res.status(403).json({
      success: false,
      message: "Not authorized to excuse students for this assignment",
    });

  if (!["published", "closed"].includes(String(assignment.status || ""))) {
    return res.status(400).json({
      success: false,
      message:
        "Assignment must be published or closed before excusing students",
    });
  }

  const studentId = toId(req.body?.studentId).trim();
  if (!studentId)
    return res
      .status(400)
      .json({ success: false, message: "studentId is required" });
  if (typeof req.body?.excused !== "boolean") {
    return res
      .status(400)
      .json({ success: false, message: "excused must be a boolean" });
  }
  const excused = req.body.excused;

  const students = await resolveTargetStudentsForAssignment(assignment);
  if (!students.some((student) => toId(student._id) === studentId)) {
    return res.status(400).json({
      success: false,
      message: "Student is not part of this assignment",
    });
  }

  if (excused) {
    const existingGrade = await Grade.exists({
      school: req.schoolId,
      assignment: assignment._id,
      student: studentId,
    });
    if (existingGrade) {
      return res.status(409).json({
        success: false,
        message:
          "This student already has a grade. Remove the grade before excusing them.",
      });
    }
    await Assignment.updateOne(
      { _id: assignment._id, school: req.schoolId },
      { $addToSet: { excusedStudentIds: studentId } },
    );
  } else {
    await Assignment.updateOne(
      { _id: assignment._id, school: req.schoolId },
      { $pull: { excusedStudentIds: studentId } },
    );
  }

  res.json({ success: true, data: { studentId, excused } });
});

const findInAppQuizGradeRows = ({ schoolId, quizId, studentIds }) =>
  Grade.find({
    school: schoolId,
    standardAssignment: quizId,
    gradingSource: "standard_test",
    student: { $in: studentIds },
  })
    .select("_id student remarks")
    .lean();

/**
 * Save teacher remarks on an in-app quiz. Marks come from the quiz itself, so
 * only the remarks of the quiz's existing gradebook rows may change here;
 * writing a manual grade row would count the quiz twice.
 */
export const saveInAppQuizRemarks = asyncHandler(async (req, res) => {
  const assignment = await Assignment.findOne({
    _id: req.params.id,
    school: req.schoolId,
  }).lean();
  if (!assignment)
    return res
      .status(404)
      .json({ success: false, message: "Assignment not found" });
  const canAccess = await verifyTeacherCanAccessAssignment(req, assignment);
  if (!canAccess)
    return res.status(403).json({
      success: false,
      message: "Not authorized to grade this assignment",
    });

  const quizId = toId(assignment.metadata?.inAppQuiz?.standardAssignmentId);
  if (!quizId)
    return res.status(400).json({
      success: false,
      message: "This assignment is not an in-app quiz.",
    });

  const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];
  if (rows.length === 0)
    return res
      .status(400)
      .json({ success: false, message: "rows must be a non-empty array" });

  const students = await resolveTargetStudentsForAssignment(assignment);
  const eligibleStudentIds = new Set(
    students.map((student) => toId(student._id)),
  );
  const remarksByStudent = new Map();
  for (const row of rows) {
    const studentId = String(row?.studentId || "").trim();
    if (!studentId || !eligibleStudentIds.has(studentId)) {
      return res.status(400).json({
        success: false,
        message: `Invalid student in remarks rows: ${studentId}`,
      });
    }
    if (row.remarks !== undefined && typeof row.remarks !== "string") {
      return res.status(400).json({
        success: false,
        message: `Remarks must be text for student ${studentId}`,
      });
    }
    remarksByStudent.set(studentId, String(row.remarks || "").trim());
  }

  const quizGrades = await findInAppQuizGradeRows({
    schoolId: req.schoolId,
    quizId,
    studentIds: [...remarksByStudent.keys()],
  });
  const gradeIdByStudent = new Map(
    quizGrades.map((grade) => [toId(grade.student), grade._id]),
  );
  const withoutGrade = [...remarksByStudent.keys()].filter(
    (studentId) => !gradeIdByStudent.has(studentId),
  );
  if (withoutGrade.length > 0) {
    return res.status(409).json({
      success: false,
      message:
        "Remarks can be added only after the student's quiz score is in the gradebook.",
      studentIds: withoutGrade,
    });
  }

  for (const [studentId, remarks] of remarksByStudent) {
    await Grade.updateOne(
      { _id: gradeIdByStudent.get(studentId), school: req.schoolId },
      { $set: { remarks } },
    );
  }

  res.json({
    success: true,
    data: { assignmentId: assignment._id, savedCount: remarksByStudent.size },
  });
});

export const gradeAssignment = asyncHandler(async (req, res) => {
  const assignment = await Assignment.findOne({
    _id: req.params.id,
    school: req.schoolId,
  });
  if (!assignment)
    return res
      .status(404)
      .json({ success: false, message: "Assignment not found" });
  const canAccess = await verifyTeacherCanAccessAssignment(req, assignment);
  if (!canAccess)
    return res.status(403).json({
      success: false,
      message: "Not authorized to grade this assignment",
    });
  if (!["published", "closed"].includes(String(assignment.status || ""))) {
    return res.status(400).json({
      success: false,
      message: "Assignment must be published or closed before grading",
    });
  }
  if (assignment.isGraded === false) {
    return res
      .status(400)
      .json({ success: false, message: "This assignment is not graded." });
  }

  const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];
  if (rows.length === 0)
    return res
      .status(400)
      .json({ success: false, message: "rows must be a non-empty array" });

  const students = await resolveTargetStudentsForAssignment(assignment);
  const eligibleStudentIds = new Set(
    students.map((student) => toId(student._id)),
  );
  const gradingDate = parseDate(req.body?.gradingDate, new Date());
  if (!gradingDate)
    return res
      .status(400)
      .json({ success: false, message: "Invalid gradingDate" });

  const month = gradingDate.getUTCMonth() + 1;
  const semester = await resolveSemesterForDate(req.schoolId, gradingDate);
  const typed = gradeTypeCategoryFromAssignmentKey(
    assignment.assignmentTypeKey,
  );
  const teacherProfile =
    req.user.role === "teacher" ? await resolveTeacherProfile(req) : null;
  const gradingTeacherId =
    teacherProfile?._id || assignment.teacher || req.user._id;
  const normalizedLessonPlanIds = await validateGradeLessonPlanLinks({
    lessonPlanIds: toArray(
      req.body?.lessonPlanIds,
      assignment.lessonPlanIds ?? [],
    ),
    schoolId: req.schoolId,
    classId: assignment.class,
    subjectId: assignment.subject,
    user: req.user,
  });

  const gradedRows = [];
  for (const row of rows) {
    const studentId = String(row?.studentId || row?.student || "").trim();
    if (!studentId || !eligibleStudentIds.has(studentId)) {
      return res.status(400).json({
        success: false,
        message: `Invalid student in grading rows: ${studentId}`,
      });
    }
    const marks = Number(row.marks);
    const maxMarks =
      row.maxMarks === undefined
        ? Number(assignment.maxMarks || 10)
        : Number(row.maxMarks);
    if (
      !Number.isFinite(marks) ||
      marks < 0 ||
      !Number.isFinite(maxMarks) ||
      maxMarks <= 0 ||
      marks > maxMarks
    ) {
      return res.status(400).json({
        success: false,
        message: `Invalid marks/maxMarks for student ${studentId}`,
      });
    }

    const existingGrade = await Grade.findOne({
      school: req.schoolId,
      assignment: assignment._id,
      student: studentId,
    })
      .select("marks maxMarks")
      .lean();
    const gradeValueChanged =
      !existingGrade ||
      Number(existingGrade.marks) !== marks ||
      Number(existingGrade.maxMarks) !== maxMarks;

    const grade = await Grade.findOneAndUpdate(
      {
        school: req.schoolId,
        assignment: assignment._id,
        student: studentId,
      },
      {
        $set: {
          marks,
          maxMarks,
          date: gradingDate,
          month,
          semester,
          title:
            assignment.title || assignment.assignmentTypeName || "Assignment",
          description: assignment.instructions || "",
          category: typed.category,
          notes: String(row.notes || "").trim(),
          remarks: String(row.remarks || "").trim(),
          subject: assignment.subject,
          class: assignment.class,
          teacher: gradingTeacherId,
          academicYear: assignment.academicYear,
          gradeType: typed.gradeType,
          assignment: assignment._id,
          gradingSource: "manual",
          lessonPlanIds: normalizedLessonPlanIds ?? [],
        },
        $setOnInsert: {
          school: req.schoolId,
          student: studentId,
        },
      },
      {
        upsert: true,
        new: true,
        setDefaultsOnInsert: true,
        runValidators: true,
      },
    );

    gradedRows.push({ studentId, grade, gradeValueChanged });
  }

  const shouldNotifyParents =
    assignment.notifyOnGrade !== false &&
    (req.body?.sendNotifications === undefined
      ? true
      : parseBoolean(req.body.sendNotifications, true));
  if (shouldNotifyParents) {
    await sendAssignGradedNotifications({
      assignment,
      gradedRows: gradedRows.filter((row) => row.gradeValueChanged),
      createdBy: req.user._id,
    });
  }

  res.json({
    success: true,
    data: {
      assignmentId: assignment._id,
      gradedCount: gradedRows.length,
    },
  });
});

export const updateAssignment = asyncHandler(async (req, res) => {
  await ensureDefaultAssignmentTypes(req.schoolId, req.user._id);

  const assignment = await Assignment.findOne({
    _id: req.params.id,
    school: req.schoolId,
  });
  if (!assignment)
    return res
      .status(404)
      .json({ success: false, message: "Assignment not found" });

  const canAccess = await verifyTeacherCanAccessAssignment(req, assignment);
  if (!canAccess)
    return res.status(403).json({
      success: false,
      message: "Not authorized to update this assignment",
    });

  const body = req.body || {};

  const classId = toId(body.classId || body.class || assignment.class);
  const subjectId = toId(body.subjectId || body.subject || assignment.subject);
  const title =
    body.title === undefined
      ? assignment.title
      : String(body.title || "").trim();
  if (!classId || !subjectId || !title) {
    return res.status(400).json({
      success: false,
      message: "classId, subjectId, and title are required",
    });
  }

  const classDoc = await Class.findOne({ _id: classId, school: req.schoolId });
  if (!classDoc) {
    return res.status(400).json({
      success: false,
      message:
        "Selected class was not found in this school. Refresh the class list and try again.",
    });
  }
  const academicYear = classDoc.academicYear;

  const subjectExistsInClass = (classDoc.subjects || []).some(
    (entry) => toId(entry.subject) === subjectId,
  );
  if (!subjectExistsInClass) {
    return res.status(400).json({
      success: false,
      message: "Selected subject is not assigned to the selected class",
    });
  }

  if (req.user.role === "teacher") {
    const teacher = await resolveTeacherProfile(req);
    if (!teacher) {
      return res
        .status(403)
        .json({ success: false, message: "Teacher profile not found" });
    }
    const authorized = await isTeacherAuthorizedForClassSubject(
      teacher._id,
      classId,
      subjectId,
    );
    if (!authorized) {
      return res.status(403).json({
        success: false,
        message: "You are not authorized for this class and subject",
      });
    }
  }

  let type = null;
  const assignmentTypeId = toId(body.assignmentTypeId || body.assignmentType);
  const assignmentTypeKey = String(body.assignmentTypeKey || "")
    .trim()
    .toLowerCase();
  if (assignmentTypeId || assignmentTypeKey) {
    type = await resolveAssignmentType({
      schoolId: req.schoolId,
      assignmentTypeId,
      assignmentTypeKey,
    });
    if (!type) {
      return res.status(400).json({
        success: false,
        message: "Assignment type not found or inactive",
      });
    }
  }
  const nextTypeKey = type?.key || assignment.assignmentTypeKey;
  if (
    nextTypeKey === "lesson_summary" &&
    assignment.assignmentTypeKey !== "lesson_summary"
  ) {
    const hasGrades = await Grade.exists({
      school: req.schoolId,
      assignment: assignment._id,
    });
    if (hasGrades) {
      return res.status(400).json({
        success: false,
        message: "This assignment has grades and cannot become ungraded.",
      });
    }
  }
  let metadata = assignment.metadata;
  if (body.metadata !== undefined) {
    metadata = body.metadata;
    if (typeof metadata === "string") {
      try {
        metadata = JSON.parse(metadata);
      } catch {
        return res
          .status(400)
          .json({ success: false, message: "metadata must be valid JSON." });
      }
    }
  }
  const requestedGoogleForm =
    body.createGoogleForm === undefined
      ? Boolean(metadata?.googleForm)
      : parseBoolean(body.createGoogleForm, false);
  const isGoogleFormAssignment =
    nextTypeKey === "google_form" || requestedGoogleForm;
  if (assignment.metadata?.googleForm?.formId && !isGoogleFormAssignment) {
    return res.status(400).json({
      success: false,
      message: "A created Google Form cannot be removed from its assignment.",
    });
  }
  if (isGoogleFormAssignment) {
    if (!isGoogleFormsEnabledForSchool(req.schoolId)) {
      return res.status(403).json({
        success: false,
        message: "Google Forms is not enabled for this school.",
      });
    }
    if (
      assignment.metadata?.googleForm?.formId &&
      body.metadata !== undefined
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Questions cannot be changed after the Google Form is created. Create a new draft to change the quiz.",
      });
    }
    try {
      if (!assignment.metadata?.googleForm?.formId) {
        metadata = {
          ...(metadata || {}),
          googleForm: {
            ...metadata?.googleForm,
            questions: validateGoogleFormQuestions(
              metadata?.googleForm?.questions,
              { requireRubric: false },
            ),
          },
        };
      }
    } catch (error) {
      return res.status(400).json({ success: false, message: error.message });
    }
  }

  const assignedDate =
    body.assignedDate === undefined
      ? assignment.assignedDate
      : parseDate(body.assignedDate, null);
  const dueDate =
    body.dueDate === undefined
      ? assignment.dueDate
      : parseDate(body.dueDate, null);
  if (body.assignedDate !== undefined && !assignedDate) {
    return res
      .status(400)
      .json({ success: false, message: "Invalid assignedDate" });
  }
  if (
    body.dueDate !== undefined &&
    body.dueDate !== null &&
    body.dueDate !== "" &&
    !dueDate
  ) {
    return res.status(400).json({ success: false, message: "Invalid dueDate" });
  }

  const requestedStudentIds = toArray(
    body.studentIds,
    Array.isArray(assignment.studentIds) ? assignment.studentIds : [],
  );
  if (
    isGoogleFormAssignment &&
    body.scope !== undefined &&
    ["selected_students", "selected"].includes(
      String(body.scope).trim().toLowerCase(),
    ) &&
    requestedStudentIds.length === 0
  ) {
    return res.status(400).json({
      success: false,
      message: "Select at least one student for this Google Form quiz.",
    });
  }
  const scope =
    body.scope === undefined
      ? normalizeScope(assignment.scope, requestedStudentIds)
      : normalizeScope(body.scope, requestedStudentIds);

  const validSelectedStudentIds =
    scope === "selected_students"
      ? await Student.find({
          school: req.schoolId,
          _id: { $in: requestedStudentIds },
          currentClass: classId,
          academicYear,
          status: "active",
        }).distinct("_id")
      : [];
  if (
    scope === "selected_students" &&
    validSelectedStudentIds.length !== requestedStudentIds.length
  ) {
    return res.status(400).json({
      success: false,
      message:
        "One or more selected students are invalid for this class and academic year",
    });
  }

  const classOrSubjectChanged =
    toId(assignment.class) !== classId ||
    toId(assignment.subject) !== subjectId;
  let normalizedLessonPlanIds;
  if (body.lessonPlanIds !== undefined) {
    normalizedLessonPlanIds = await validateGradeLessonPlanLinks({
      lessonPlanIds: toArray(body.lessonPlanIds),
      schoolId: req.schoolId,
      classId,
      subjectId,
      user: req.user,
    });
  } else if (classOrSubjectChanged) {
    // Class/subject changed but caller didn't update lesson plans — clear them
    normalizedLessonPlanIds = [];
  } else {
    // Lesson plans untouched and class/subject unchanged — keep existing
    normalizedLessonPlanIds = assignment.lessonPlanIds || [];
  }

  const status =
    body.status &&
    ["draft", "published", "closed", "archived"].includes(
      String(body.status).toLowerCase(),
    )
      ? String(body.status).toLowerCase()
      : assignment.status;

  assignment.academicYear = academicYear;
  assignment.class = classId;
  assignment.subject = subjectId;
  assignment.title = title;
  assignment.summary =
    body.summary === undefined
      ? assignment.summary || ""
      : String(body.summary || "")
          .trim()
          .slice(0, 500);
  assignment.instructions =
    body.instructions === undefined
      ? assignment.instructions
      : String(body.instructions || "").trim();
  assignment.assignedDate = assignedDate;
  assignment.dueDate = dueDate;
  assignment.scope = scope;
  assignment.studentIds =
    scope === "selected_students" ? validSelectedStudentIds : [];
  assignment.lessonPlanIds = normalizedLessonPlanIds ?? [];
  const nextIsGraded = nextTypeKey !== "lesson_summary";
  const maxMarksFallback =
    assignment.maxMarks > 0
      ? assignment.maxMarks
      : Number(type?.defaults?.maxMarks || 10);
  assignment.maxMarks = !nextIsGraded
    ? 0
    : body.maxMarks === undefined
      ? maxMarksFallback
      : parsePositiveNumber(body.maxMarks, maxMarksFallback);
  assignment.isGraded = nextIsGraded;
  assignment.allowLateSubmission =
    body.allowLateSubmission === undefined
      ? assignment.allowLateSubmission
      : parseBoolean(body.allowLateSubmission, assignment.allowLateSubmission);
  assignment.notifyOnAssign =
    body.notifyOnAssign === undefined
      ? assignment.notifyOnAssign
      : parseBoolean(body.notifyOnAssign, assignment.notifyOnAssign);
  assignment.notifyAudience =
    body.notifyAudience === undefined
      ? parseNotifyAudience(assignment.notifyAudience, "both")
      : parseNotifyAudience(body.notifyAudience, assignment.notifyAudience);
  assignment.notifyOnGrade = !nextIsGraded
    ? false
    : body.notifyOnGrade === undefined
      ? assignment.notifyOnGrade
      : parseBoolean(body.notifyOnGrade, assignment.notifyOnGrade);

  // In-app quiz questions can be edited until the quiz is published; after that
  // the linked General test is the source of truth and the set is locked.
  const existingInAppQuiz = assignment.metadata?.inAppQuiz || null;
  const linkedInAppQuizIdBeforeEdit = toId(existingInAppQuiz?.standardAssignmentId);
  let sanitizedInAppQuestions = null;
  if (body.metadata !== undefined) {
    const rawInAppQuestions = metadata?.inAppQuiz?.questions;
    const wantsInApp =
      Array.isArray(rawInAppQuestions) && rawInAppQuestions.length > 0;
    if (wantsInApp) {
      if (isGoogleFormAssignment) {
        return res.status(400).json({
          success: false,
          message:
            "Choose either an in-app quiz or a Google Form for this assignment, not both.",
        });
      }
      const { questions, error } = sanitizeInAppQuizQuestions(
        rawInAppQuestions,
        existingInAppQuiz?.questions,
      );
      if (error) {
        return res.status(400).json({ success: false, message: error });
      }
      if (existingInAppQuiz?.standardAssignmentId) {
        const unchanged =
          JSON.stringify(questions) ===
          JSON.stringify(existingInAppQuiz.questions || []);
        if (!unchanged) {
          return res.status(400).json({
            success: false,
            message:
              "The in-app quiz questions cannot be changed after it is published. Create a new draft to change the quiz.",
          });
        }
      }
      sanitizedInAppQuestions = questions;
      metadata = {
        ...(metadata || {}),
        // A published quiz keeps its stored config: the form does not send the
        // linked quiz id, and losing it would publish a second, empty quiz.
        inAppQuiz: existingInAppQuiz?.standardAssignmentId
          ? { ...existingInAppQuiz }
          : {
              ...metadata.inAppQuiz,
              questions,
              questionCount: questions.length,
              resultsVisibility: resolveInAppQuizResultsVisibility(
                metadata.inAppQuiz.resultsVisibility,
              ),
            },
      };
    } else if (existingInAppQuiz?.standardAssignmentId) {
      return res.status(400).json({
        success: false,
        message: "A published in-app quiz cannot be removed from its assignment.",
      });
    }
  }

  assignment.metadata = metadata;
  if (
    sanitizedInAppQuestions &&
    !assignment.metadata?.inAppQuiz?.gradebookCategory &&
    type?.gradebookCategory
  ) {
    assignment.metadata = {
      ...assignment.metadata,
      inAppQuiz: {
        ...assignment.metadata.inAppQuiz,
        gradebookCategory: type.gradebookCategory,
      },
    };
  }
  if (sanitizedInAppQuestions) {
    assignment.maxMarks = sanitizedInAppQuestions.length;
  }

  if (
    status === "published" &&
    isGoogleFormAssignment &&
    !assignment.metadata?.googleForm?.formId
  ) {
    try {
      const form = await createGoogleQuiz({
        assignment,
        actorId: req.user._id,
        schoolId: req.schoolId,
        questions: assignment.metadata?.googleForm?.questions,
      });
      assignment.metadata = {
        ...assignment.metadata,
        googleForm: { ...assignment.metadata.googleForm, ...form },
      };
    } catch (error) {
      logger.error("Google Form quiz update/publish failed", {
        assignmentId: String(assignment._id),
        code: error?.code,
        message: error?.message,
      });
      const failureStatus =
        error?.code === "INVALID_QUIZ"
          ? 400
          : ["NOT_CONNECTED", "MISSING_SCOPES", "AUTH_REVOKED"].includes(
                error?.code,
              )
            ? 403
            : 502;
      return res.status(failureStatus).json({
        success: false,
        message:
          error?.code === "INVALID_QUIZ"
            ? error.message
            : error?.code === "NOT_CONNECTED"
              ? "Connect Google Forms before publishing this assignment."
              : "Google Form creation failed. The assignment remains unchanged.",
        code: error?.code || "GOOGLE_FORMS_CREATE_FAILED",
      });
    }
  }

  if (
    status === "published" &&
    assignment.metadata?.inAppQuiz?.questions?.length > 0 &&
    !assignment.metadata?.inAppQuiz?.standardAssignmentId
  ) {
    try {
      const quiz = await materializeInAppQuiz({
        assignment,
        schoolId: req.schoolId,
        actorUserId: req.user._id,
      });
      assignment.metadata = {
        ...assignment.metadata,
        inAppQuiz: { ...assignment.metadata.inAppQuiz, ...quiz },
      };
    } catch (error) {
      logger.error("In-app quiz update/publish failed", {
        assignmentId: String(assignment._id),
        code: error?.code,
        message: error?.message,
      });
      const failureStatus = error instanceof InAppQuizError ? error.status : 502;
      return res.status(failureStatus).json({
        success: false,
        message:
          error instanceof InAppQuizError
            ? error.message
            : "In-app quiz creation failed. The assignment remains unchanged.",
        code: error?.code || "IN_APP_QUIZ_CREATE_FAILED",
      });
    }
  }

  // A published in-app quiz answers through its linked StandardAssignment, so
  // its answering window has to move with this assignment's due date and status.
  if (linkedInAppQuizIdBeforeEdit) {
    try {
      await syncInAppQuizWindow({ assignment, status });
    } catch (error) {
      logger.error("In-app quiz window sync failed", {
        assignmentId: String(assignment._id),
        message: error?.message,
      });
      return res.status(502).json({
        success: false,
        message:
          "The in-app quiz window could not be updated. The assignment remains unchanged.",
        code: "IN_APP_QUIZ_SYNC_FAILED",
      });
    }
  }

  assignment.status = status;

  // Update links if provided
  if (body.links !== undefined) {
    const rawLinks =
      typeof body.links === "string"
        ? JSON.parse(body.links || "[]")
        : body.links;
    assignment.links = validateLinks(rawLinks);
  }

  // Handle attachment removals
  if (body.removeAttachmentIds) {
    const removeIds =
      typeof body.removeAttachmentIds === "string"
        ? JSON.parse(body.removeAttachmentIds || "[]")
        : body.removeAttachmentIds;
    if (Array.isArray(removeIds) && removeIds.length > 0) {
      const removeSet = new Set(removeIds.map(String));
      const toRemove = (assignment.attachments || []).filter((att) =>
        removeSet.has(toId(att._id)),
      );
      await deleteAttachmentFiles(toRemove);
      assignment.attachments = (assignment.attachments || []).filter(
        (att) => !removeSet.has(toId(att._id)),
      );
    }
  }

  // Upload new attachment files
  const files = Array.isArray(req.files) ? req.files : [];
  if (files.length > 0) {
    const uploadedAttachments = await uploadAttachmentFiles(
      files,
      req.schoolId,
      assignment._id,
    );
    assignment.attachments = [
      ...(assignment.attachments || []),
      ...uploadedAttachments,
    ];
  }

  if (type) {
    assignment.assignmentType = type._id;
    assignment.assignmentTypeKey = type.key;
    assignment.assignmentTypeName = type.name;
  }

  if (status === "published" && !assignment.publishedAt) {
    assignment.publishedAt = new Date();
    assignment.publishedBy = req.user._id;
  }

  await assignment.save();

  const populated = await Assignment.findById(assignment._id)
    .populate("assignmentType", "key name")
    .populate("class", "name grade section")
    .populate("subject", "name code")
    .populate("lessonPlanIds", "title date")
    .lean();

  // Keeps already-posted coursework in step with edits; opting in here posts it for the first time.
  const classroom = await runClassroomSync(
    req,
    assignment,
    parseBoolean(body.classroomPublish, false),
  );

  res.json({
    success: true,
    data: {
      assignment: mapAssignmentSummary(populated, { includeAnswerKey: true }),
      ...(classroom ? { classroom } : {}),
    },
  });
});

export const deleteAssignment = asyncHandler(async (req, res) => {
  const assignment = await Assignment.findOne({
    _id: req.params.id,
    school: req.schoolId,
  });
  if (!assignment)
    return res
      .status(404)
      .json({ success: false, message: "Assignment not found" });

  const canAccess = await verifyTeacherCanAccessAssignment(req, assignment);
  if (!canAccess)
    return res.status(403).json({
      success: false,
      message: "Not authorized to delete this assignment",
    });

  const gradeDeleteResult = await Grade.deleteMany({
    school: req.schoolId,
    assignment: assignment._id,
  });
  await GoogleFormSubmission.deleteMany({
    school: req.schoolId,
    assignment: assignment._id,
  });

  // Clean up attachment files from storage
  await deleteAttachmentFiles(assignment.attachments);
  await googleDriveFileService.trashFilesBestEffort(
    req.user._id,
    (assignment.driveAttachments || []).map((att) => att.fileId),
  );

  await assignment.deleteOne();

  // The Classroom coursework itself is left untouched; only the app-side link record is removed.
  await AssignmentClassroomLink.deleteMany({
    school: req.schoolId,
    assignment: assignment._id,
  });

  res.json({
    success: true,
    message: "Assignment deleted successfully",
    data: {
      assignmentId: assignment._id,
      deletedGradesCount: gradeDeleteResult?.deletedCount || 0,
    },
  });
});

export const getAssignmentAttachmentUrl = asyncHandler(async (req, res) => {
  const assignment = await Assignment.findOne({
    _id: req.params.id,
    school: req.schoolId,
  }).lean();
  if (!assignment)
    return res
      .status(404)
      .json({ success: false, message: "Assignment not found" });

  if (req.user.role === "student") {
    if (!["published", "closed"].includes(assignment.status)) {
      return res
        .status(404)
        .json({ success: false, message: "Assignment not found" });
    }
    const student = await Student.findOne({
      user: req.user._id,
      school: req.schoolId,
      academicYear: assignment.academicYear,
      status: "active",
    })
      .select("_id currentClass")
      .lean();
    if (!student || !isStudentTargetedByAssignment(student, assignment)) {
      return res
        .status(403)
        .json({ success: false, message: "Not authorized" });
    }
  } else {
    const canAccess = await verifyTeacherCanAccessAssignment(req, assignment);
    if (!canAccess)
      return res
        .status(403)
        .json({ success: false, message: "Not authorized" });
  }

  const attachmentId = req.params.attachmentId;
  const attachment = (assignment.attachments || []).find(
    (att) => toId(att._id) === attachmentId,
  );
  if (!attachment)
    return res
      .status(404)
      .json({ success: false, message: "Attachment not found" });

  const signedUrl = await getSignedUrl(attachment.storageKey);
  res.json({
    success: true,
    data: {
      url: signedUrl,
      fileName: attachment.fileName,
      mimeType: attachment.mimeType,
    },
  });
});

export const uploadDriveAttachments = asyncHandler(async (req, res) => {
  const assignment = await Assignment.findOne({
    _id: req.params.id,
    school: req.schoolId,
  });
  if (!assignment)
    return res
      .status(404)
      .json({ success: false, message: "Assignment not found" });
  const canAccess = await verifyTeacherCanAccessAssignment(req, assignment);
  if (!canAccess)
    return res.status(403).json({
      success: false,
      message: "Not authorized to modify this assignment",
    });

  const files = Array.isArray(req.files) ? req.files : [];
  if (files.length === 0) {
    return res
      .status(400)
      .json({ success: false, message: "Choose at least one file to upload." });
  }
  if (!(await googleDriveFileService.isConnected(req.user._id))) {
    return res.status(403).json({
      success: false,
      code: "DRIVE_FILE_NOT_CONNECTED",
      message: "Connect Google Drive for attachments before uploading files.",
    });
  }

  // Private sources stay in the teacher's Drive; student-facing ones also get a
  // view link so families and Classroom can open them.
  const visibility =
    String(req.body?.visibility || "").trim().toLowerCase() === "private"
      ? "private"
      : "students";

  const uploaded = [];
  try {
    for (const file of files) {
      const entry = await googleDriveFileService.uploadAttachmentFile(
        req.user._id,
        file,
        { share: visibility === "students" },
      );
      uploaded.push({ ...entry, visibility });
    }
  } catch (error) {
    // A half-finished batch must not leave shared files the app never lists.
    await googleDriveFileService.trashFilesBestEffort(
      req.user._id,
      uploaded.map((att) => att.fileId),
    );
    throw error;
  }

  assignment.driveAttachments = [
    ...(assignment.driveAttachments || []),
    ...uploaded,
  ];
  await assignment.save();
  res.json({
    success: true,
    data: { driveAttachments: assignment.driveAttachments },
  });
});

export const deleteDriveAttachment = asyncHandler(async (req, res) => {
  const assignment = await Assignment.findOne({
    _id: req.params.id,
    school: req.schoolId,
  });
  if (!assignment)
    return res
      .status(404)
      .json({ success: false, message: "Assignment not found" });
  const canAccess = await verifyTeacherCanAccessAssignment(req, assignment);
  if (!canAccess)
    return res.status(403).json({
      success: false,
      message: "Not authorized to modify this assignment",
    });

  const fileId = String(req.params.fileId || "");
  const entry = (assignment.driveAttachments || []).find(
    (att) => att.fileId === fileId,
  );
  if (!entry)
    return res
      .status(404)
      .json({ success: false, message: "Attachment not found" });

  // Without a live connection the row still comes off the assignment; the
  // file itself stays in the teacher's Drive until they remove it there.
  if (await googleDriveFileService.isConnected(req.user._id)) {
    await googleDriveFileService.trashFile(req.user._id, fileId);
  }
  assignment.driveAttachments = (assignment.driveAttachments || []).filter(
    (att) => att.fileId !== fileId,
  );
  await assignment.save();
  res.json({
    success: true,
    data: { driveAttachments: assignment.driveAttachments },
  });
});

export const updateDriveAttachmentVisibility = asyncHandler(async (req, res) => {
  const assignment = await Assignment.findOne({
    _id: req.params.id,
    school: req.schoolId,
  });
  if (!assignment)
    return res
      .status(404)
      .json({ success: false, message: "Assignment not found" });
  const canAccess = await verifyTeacherCanAccessAssignment(req, assignment);
  if (!canAccess)
    return res.status(403).json({
      success: false,
      message: "Not authorized to modify this assignment",
    });

  const visibility = String(req.body?.visibility || "")
    .trim()
    .toLowerCase();
  if (!["students", "private"].includes(visibility)) {
    return res.status(400).json({
      success: false,
      message: "visibility must be students or private",
    });
  }

  const fileId = String(req.params.fileId || "");
  const entry = (assignment.driveAttachments || []).find(
    (att) => att.fileId === fileId,
  );
  if (!entry)
    return res
      .status(404)
      .json({ success: false, message: "Attachment not found" });

  // App-side visibility changes even when Drive cannot be reached; the link
  // permission is the part that depends on the teacher's Google connection.
  const warnings = [];
  try {
    if (visibility === "students") {
      await googleDriveFileService.shareFile(req.user._id, fileId);
    } else {
      await googleDriveFileService.restrictFile(req.user._id, fileId);
    }
  } catch (error) {
    if (error?.code === "DRIVE_FILE_NOT_CONNECTED") {
      warnings.push("DRIVE_FILE_NOT_CONNECTED");
    } else {
      warnings.push("DRIVE_FILE_API_FAILED");
    }
  }

  entry.visibility = visibility;
  await assignment.save();

  res.json({
    success: true,
    data: {
      driveAttachments: assignment.driveAttachments,
      warning: warnings[0] || "",
    },
  });
});

/**
 * Draft quiz questions for the Google Form builder. The source is either this
 * class and subject's own lesson plans, or one ephemeral PDF/photo. Nothing is
 * saved here — the teacher edits the drafts in the drawer before saving.
 */
export const draftAssignmentQuestions = asyncHandler(async (req, res) => {
  if (!isGoogleFormsEnabledForSchool(req.schoolId)) {
    return res.status(403).json({
      success: false,
      code: "GOOGLE_FORMS_DISABLED",
      message:
        "Google Forms is not enabled for this school. Ask your administrator to enable it before drafting quiz questions.",
    });
  }

  const body = req.body || {};
  const classId = toId(body.classId || body.class);
  const subjectId = toId(body.subjectId || body.subject);
  if (!classId || !subjectId) {
    return res.status(400).json({
      success: false,
      code: "DRAFT_CLASS_SUBJECT_REQUIRED",
      message: "Choose a class and subject first.",
    });
  }

  const classDoc = await Class.findOne({ _id: classId, school: req.schoolId })
    .select("_id subjects")
    .lean();
  if (!classDoc) {
    return res.status(400).json({
      success: false,
      code: "DRAFT_CLASS_INVALID",
      message:
        "Selected class was not found in this school. Refresh the class list and try again.",
    });
  }
  const subjectExistsInClass = (classDoc.subjects || []).some(
    (entry) => toId(entry.subject) === subjectId,
  );
  if (!subjectExistsInClass) {
    return res.status(400).json({
      success: false,
      code: "DRAFT_SUBJECT_INVALID",
      message: "Selected subject is not assigned to the selected class",
    });
  }

  if (req.user.role === "teacher") {
    const teacher = await resolveTeacherProfile(req);
    if (!teacher) {
      return res
        .status(403)
        .json({ success: false, message: "Teacher profile not found" });
    }
    const authorized = await isTeacherAuthorizedForClassSubject(
      teacher._id,
      classId,
      subjectId,
    );
    if (!authorized) {
      return res.status(403).json({
        success: false,
        code: "DRAFT_NOT_AUTHORIZED",
        message: "You are not authorized for this class and subject",
      });
    }
  }

  const lessonPlanIds = toArray(body.lessonPlanIds).filter(Boolean);
  const hasSourceFile = Boolean(
    req.file || String(body.sourceFileId || "").trim(),
  );
  if (!hasSourceFile && lessonPlanIds.length === 0) {
    return res.status(400).json({
      success: false,
      code: "DRAFT_SOURCE_REQUIRED",
      message:
        "Choose lesson plans for this class and subject, or add a PDF or photo source.",
    });
  }

  const count = clampDraftCount(body.count);
  const types = normalizeDraftTypes(toArray(body.types));
  const usage = { feature: "assignment_question_draft" };

  const extracted = await resolveDraftSourceText(req, usage);
  if (extracted) {
    const result = await draftQuestionsFromText({
      sourceText: extracted.text,
      count,
      types,
      usage,
    });
    return res.json({
      success: true,
      data: {
        questions: result.questions,
        source: {
          kind: extracted.sourceType,
          characters: extracted.text.length,
          truncated: extracted.truncated || result.truncatedSource,
        },
      },
    });
  }

  const validLessonPlanIds = await validateGradeLessonPlanLinks({
    lessonPlanIds,
    schoolId: req.schoolId,
    classId,
    subjectId,
    user: req.user,
  });
  const lessons = await LessonPlan.find({ _id: { $in: validLessonPlanIds } })
    .select(
      "title topic summary description previousKnowledge teachingObjectives objectives.text vocabulary activities assessmentMethods resources stages extractedMaterialText contextText",
    )
    .lean();
  const result = await draftQuestionsFromLessonPlans({
    lessons,
    count,
    types,
    usage,
  });

  res.json({
    success: true,
    data: {
      questions: result.questions,
      source: {
        kind: "lesson_plans",
        lessonCount: lessons.length,
        truncated: result.truncatedSource,
      },
    },
  });
});

/**
 * Draft a title and summary for an ungraded Lesson Summary assignment from one
 * ephemeral PDF/photo. Nothing is saved — the teacher edits the draft in the
 * form before creating the assignment.
 */
export const draftAssignmentSummary = asyncHandler(async (req, res) => {
  const usage = { feature: "assignment_lesson_summary_draft" };
  const extracted = await resolveDraftSourceText(req, usage);
  if (!extracted) {
    return res.status(400).json({
      success: false,
      code: "DRAFT_SOURCE_REQUIRED",
      message: "Add a PDF or photo source before drafting the lesson summary.",
    });
  }
  const result = await draftLessonSummaryFromText({
    sourceText: extracted.text,
    usage,
  });

  res.json({
    success: true,
    data: {
      title: result.title,
      instructions: result.instructions,
      source: {
        kind: extracted.sourceType,
        characters: extracted.text.length,
        truncated: extracted.truncated,
      },
    },
  });
});

/**
 * Draft an assignment's title, short summary and student instructions from one
 * ephemeral PDF/photo for any assignment type. The source file is never saved
 * here; attaching it is a separate, explicit choice in the drawer.
 */
export const draftAssignmentBrief = asyncHandler(async (req, res) => {
  const body = req.body || {};
  const classId = toId(body.classId || body.class);
  const subjectId = toId(body.subjectId || body.subject);
  if (!classId || !subjectId) {
    return res.status(400).json({
      success: false,
      code: "DRAFT_CLASS_SUBJECT_REQUIRED",
      message: "Choose a class and subject first.",
    });
  }

  const classDoc = await Class.findOne({ _id: classId, school: req.schoolId })
    .select("_id subjects")
    .lean();
  if (!classDoc) {
    return res.status(400).json({
      success: false,
      code: "DRAFT_CLASS_INVALID",
      message:
        "Selected class was not found in this school. Refresh the class list and try again.",
    });
  }
  const subjectExistsInClass = (classDoc.subjects || []).some(
    (entry) => toId(entry.subject) === subjectId,
  );
  if (!subjectExistsInClass) {
    return res.status(400).json({
      success: false,
      code: "DRAFT_SUBJECT_INVALID",
      message: "Selected subject is not assigned to the selected class",
    });
  }

  if (req.user.role === "teacher") {
    const teacher = await resolveTeacherProfile(req);
    if (!teacher) {
      return res
        .status(403)
        .json({ success: false, message: "Teacher profile not found" });
    }
    const authorized = await isTeacherAuthorizedForClassSubject(
      teacher._id,
      classId,
      subjectId,
    );
    if (!authorized) {
      return res.status(403).json({
        success: false,
        code: "DRAFT_NOT_AUTHORIZED",
        message: "You are not authorized for this class and subject",
      });
    }
  }

  const type = await resolveAssignmentType({
    schoolId: req.schoolId,
    assignmentTypeId: toId(body.assignmentTypeId || body.assignmentType),
    assignmentTypeKey: String(body.assignmentTypeKey || "")
      .trim()
      .toLowerCase(),
  });
  if (!type) {
    return res.status(400).json({
      success: false,
      code: "DRAFT_TYPE_REQUIRED",
      message: "Choose an assignment type first.",
    });
  }

  const usage = { feature: "assignment_brief_draft" };
  const extracted = await resolveDraftSourceText(req, usage);
  if (!extracted) {
    return res.status(400).json({
      success: false,
      code: "DRAFT_SOURCE_REQUIRED",
      message: "Add a PDF or photo source before drafting the assignment.",
    });
  }
  const sourceUsage = normalizeBriefSourceUsage(body.sourceUsage);
  const formContext = toArray(body.formContext).filter(Boolean);
  const result = await draftAssignmentBriefFromText({
    sourceText: extracted.text,
    assignmentTypeKey: type.key,
    assignmentTypeName: type.name,
    sourceUsage,
    formContext,
    isGraded: type.key !== "lesson_summary",
    usage,
  });

  res.json({
    success: true,
    data: {
      title: result.title,
      summary: result.summary,
      instructions: result.instructions,
      source: {
        kind: extracted.sourceType,
        characters: extracted.text.length,
        truncated: extracted.truncated,
      },
    },
  });
});
