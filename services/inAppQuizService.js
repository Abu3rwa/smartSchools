import Class from "../models/Class.js";
import Subject from "../models/Subject.js";
import AssignmentType from "../models/AssignmentType.js";
import StandardAssignment from "../models/StandardAssignment.js";
import {
  createStandardAssignmentWithPool,
  sanitizeImportedQuestions,
} from "./standardAssignmentService.js";
import {
  questionStandardRefs,
  resolveQuestionStandards,
} from "./questionStandardResolver.js";
import { resolveOrCreateGeneralStandard } from "./hiddenStandardService.js";
import {
  DEFAULT_GENERAL_TEST_CATEGORY,
  normalizeGradebookCategoryKey,
  resolveGradebookCategory,
} from "../utils/gradebookCategories.js";
import { findNewQuestionProblem } from "../utils/questionQuality.js";

const RESULTS_VISIBILITY = new Set(["immediate", "manual_release"]);
const DEFAULT_RESULTS_VISIBILITY = "manual_release";

/** Thrown when an authored in-app question set cannot be turned into a quiz. */
export class InAppQuizError extends Error {
  constructor(message, { status = 400, code = "INVALID_IN_APP_QUIZ" } = {}) {
    super(message);
    this.name = "InAppQuizError";
    this.status = status;
    this.code = code;
  }
}

/**
 * The authored question set is validated by the same importer the Standards
 * general test uses, so an in-app quiz and an imported general test are graded
 * by one rule set.
 */
export const sanitizeInAppQuizQuestions = (rawQuestions, storedQuestions = []) => {
  const { questions, error } = sanitizeImportedQuestions(rawQuestions);
  if (error) return { questions, error };
  const weak = findNewQuestionProblem(questions, storedQuestions);
  return weak ? { questions: [], error: weak.message } : { questions, error: null };
};

export const resolveInAppQuizResultsVisibility = (value) => {
  const normalized = String(value || "").trim().toLowerCase();
  return RESULTS_VISIBILITY.has(normalized) ? normalized : DEFAULT_RESULTS_VISIBILITY;
};

const toId = (value) => (value == null ? "" : String(value));

/**
 * A teacher picks a due date, not a time, and the stored value is UTC midnight
 * of that day. The answering window therefore ends when that day ends; using
 * the stored instant directly would close the quiz the moment the day begins.
 */
export const resolveInAppQuizWindowEnd = (value) => {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  date.setUTCHours(23, 59, 59, 999);
  return date;
};

/**
 * Keep the linked quiz's window in step with its class assignment: closing the
 * assignment stops answering now, while publishing it reopens the window
 * through the end of the due day. Runs on every edit so a quiz materialized
 * under the old instant-based window repairs itself.
 */
export const syncInAppQuizWindow = async ({ assignment, status }) => {
  const linkedId = toId(assignment?.metadata?.inAppQuiz?.standardAssignmentId);
  if (!linkedId) return null;
  const endAt =
    status === "published"
      ? resolveInAppQuizWindowEnd(assignment.dueDate)
      : new Date();
  await StandardAssignment.updateOne(
    { _id: linkedId, school: assignment.school },
    {
      $set: {
        dueDate: assignment.dueDate || null,
        "practiceConfig.availability.endAt": endAt,
      },
    },
  );
  return { endAt };
};

/**
 * Resolve the optional standard chosen per question to a real Standard in this
 * class's subject and grade. A manual picker sends an ObjectId; a CSV column
 * sends a standard code. Anything that does not resolve rejects the whole quiz
 * before a pool or assignment is written, so a bad tag can never be stored.
 */
const attachQuestionStandards = async ({ questions, rawQuestions, schoolId, subjectId, gradeLevel }) => {
  const refs = questionStandardRefs(rawQuestions);
  if (refs.length === 0) return questions;

  const { resolved, unresolved } = await resolveQuestionStandards({
    refs,
    schoolId,
    subjectId,
    gradeLevel,
  });
  if (unresolved.length > 0) {
    const { index, value } = unresolved[0];
    throw new InAppQuizError(
      `Question ${index + 1}: the standard "${value}" is not in this class's subject and grade.`,
      { status: 400, code: "INVALID_QUESTION_STANDARD" }
    );
  }

  return questions.map((question, index) => (
    resolved.has(index) ? { ...question, standard: resolved.get(index) } : question
  ));
};

/**
 * Drafts saved before the type carried a category have no stored category.
 * Fall back to the assignment's type so a Quiz assignment still records under
 * the Quiz category instead of the generic default.
 */
const resolveTypeGradebookCategory = async (assignment) => {
  const filter = assignment?.assignmentType
    ? { _id: assignment.assignmentType }
    : assignment?.assignmentTypeKey
      ? { key: assignment.assignmentTypeKey }
      : null;
  if (!filter) return null;
  if (assignment.school) filter.school = assignment.school;
  const typeDoc = await AssignmentType.findOne(filter)
    .select("gradebookCategory")
    .lean();
  return typeDoc?.gradebookCategory || null;
};

/**
 * Turn the teacher's authored questions into a published General-test
 * StandardAssignment the practice engine can serve. The class Assignment stays
 * the single card in the hub; this quiz is linked from `metadata.inAppQuiz`.
 *
 * The function is idempotent: an assignment that already has a linked quiz is
 * returned unchanged, so a retry after a partial save never creates a second one.
 */
export const materializeInAppQuiz = async ({ assignment, schoolId, actorUserId }) => {
  const existing = assignment?.metadata?.inAppQuiz || {};
  if (existing.standardAssignmentId) {
    return {
      standardAssignmentId: toId(existing.standardAssignmentId),
      questionCount: Number(existing.questionCount) || null,
      gradebookCategory: normalizeGradebookCategoryKey(existing.gradebookCategory) || null,
      resultsVisibility: resolveInAppQuizResultsVisibility(existing.resultsVisibility),
    };
  }

  const { questions, error } = sanitizeImportedQuestions(existing.questions);
  if (error || questions.length === 0) {
    throw new InAppQuizError(error || "Add at least one question before publishing.");
  }

  const classDoc = await Class.findOne({ _id: assignment.class, school: schoolId }).lean();
  if (!classDoc) {
    throw new InAppQuizError("The assignment's class could not be found.", { status: 400 });
  }
  const subjectDoc = await Subject.findById(assignment.subject).select("name code").lean();

  const taggedQuestions = await attachQuestionStandards({
    questions,
    rawQuestions: Array.isArray(existing.questions) ? existing.questions : [],
    schoolId,
    subjectId: assignment.subject,
    gradeLevel: classDoc.grade,
  });

  const requestedCategory = existing.gradebookCategory
    ? existing.gradebookCategory
    : await resolveTypeGradebookCategory(assignment);
  const resolvedCategory = await resolveGradebookCategory({
    schoolId,
    academicYear: assignment.academicYear,
    requested: requestedCategory,
  });
  if (!resolvedCategory.isValid) {
    throw new InAppQuizError("Choose one of the school's gradebook categories.");
  }
  const gradebookCategory = resolvedCategory.category || DEFAULT_GENERAL_TEST_CATEGORY;

  const standard = await resolveOrCreateGeneralStandard({
    schoolId,
    subjectId: assignment.subject,
    classDoc,
    subjectDoc,
    userId: actorUserId,
  });

  const totalMarks = questions.length;
  const resultsVisibility = resolveInAppQuizResultsVisibility(existing.resultsVisibility);
  const selectedStudents = assignment.scope === "selected_students"
    ? (assignment.studentIds || [])
    : [];

  const { assignment: standardAssignment } = await createStandardAssignmentWithPool({
    schoolId,
    actorUserId,
    standard,
    classId: assignment.class,
    subjectId: assignment.subject,
    subjectName: subjectDoc?.name || "General Studies",
    teacherId: assignment.teacher,
    students: selectedStudents,
    dueDate: assignment.dueDate || null,
    instructions: assignment.instructions || "",
    title: assignment.title,
    academicYear: assignment.academicYear,
    semester: null,
    gradebookCategory,
    practiceConfig: {
      sessionType: "assessment",
      questionLimit: totalMarks,
      availability: {
        startAt: null,
        endAt: resolveInAppQuizWindowEnd(assignment.dueDate),
      },
    },
    assessmentConfig: {
      maxMarks: totalMarks,
      passMarks: 0,
      resultsVisibility,
    },
    preGeneratedQuestionCount: totalMarks,
    aiLanguages: ["en"],
    importedQuestions: taggedQuestions,
    // The teacher authored every question, so the pool goes live immediately.
    questionWorkflow: {
      requireApprovalBeforeStudentAccess: false,
      status: "published",
      currentPoolVersion: 1,
    },
    // The class Assignment owns parent/student notifications, not the quiz.
    notifyParents: false,
    notifyStudents: false,
  });

  return {
    standardAssignmentId: toId(standardAssignment._id),
    questionCount: totalMarks,
    gradebookCategory,
    resultsVisibility,
    maxMarks: totalMarks,
  };
};
