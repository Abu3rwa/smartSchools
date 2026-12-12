import mongoose from "mongoose";
import Student from "../models/Student.js";
import Subject from "../models/Subject.js";
import GradebookConfig from "../models/GradebookConfig.js";
import { ReportProfile } from "../models/ReportProfile.js";
import { buildEvidencePack } from "./reportEvidence/index.js";
import {
  calculateAcademicPeriodRange,
  calculateReportDateRange,
} from "../utils/reportDateRange.js";
import { inferAcademicYear } from "../utils/academicYear.js";
import {
  endOfDayInTimeZone,
  startOfDayInTimeZone,
} from "./reportEvidence/dateRange.js";
import { resolveTimeZone } from "../utils/schoolTimezone.js";
import { validateReportConfig } from "../config/reportGeneratorConfig.js";
import { ensureTeacherCanAccessStudent } from "./mapPracticeAccessService.js";
import { userIsAdmin, userSchoolId } from "./reportAccessScope.js";

// Only measured numbers survive into the snapshot — no free-form facts, no
// per-subject arrays. The parent email renders exactly these and nothing else.
const SNAPSHOT_METRICS = {
  grades: ["average", "totalMarks", "totalMax"],
  attendance: ["attendanceRate", "totalDays", "absent"],
  spelling: ["accuracy", "totalSessions", "uniqueMissedWords"],
  homework: ["completionRate", "totalAssignments", "overdue"],
  standards: ["overallPct", "masteredCount", "totalStandards"],
  behavior: ["totalIncidents"],
  liveLessons: ["participationRate", "sessionsAnswered", "sessionsAvailable"],
  classwork: ["checksRun", "checksSubmitted", "participationRate", "averageScorePct"],
};

const compactMetrics = (source, metrics = {}) =>
  Object.fromEntries(
    (SNAPSHOT_METRICS[source] || [])
      .filter((key) => typeof metrics[key] === "number")
      .map((key) => [key, metrics[key]]),
  );

// "no records this period" and "could not read this source" are different
// facts; a teacher must never mistake the second for the first.
export const summarizeEvidence = (evidencePack) => ({
  availableSources: evidencePack.availableSources,
  noDataSources: evidencePack.noDataSources,
  failedSources: evidencePack.failedSources,
  totalRecordCount: evidencePack.totalRecordCount,
  sources: Object.fromEntries(
    Object.entries(evidencePack.results).map(([key, val]) => [
      key,
      {
        available: val.available,
        status: val.status,
        recordCount: val.recordCount,
        trend: val.trend,
        metrics: compactMetrics(key, val.metrics),
        // Raw collector errors can carry connection strings and internal paths;
        // the teacher gets an actionable label, the detail stays in server logs.
        error: val.status === "failed" ? "This source could not be read. Try again, or contact your administrator if it persists." : null,
      },
    ]),
  ),
});

const fail = (status, message, code) => ({ error: { status, message, code } });

// Everything generate and the evidence pre-check must agree on: the same
// configuration validation, student access, period, class/subject checks,
// profile resolution and evidence build. No AI and no draft here.
export const prepareEvidenceStage = async (req, body = {}) => {
  const {
    studentId,
    classId: submittedClassId,
    reportType = "monthly",
    dateRange,
    sources,
    sections: submittedSections,
    profileId,
    subjectId,
    academicYear,
    term,
  } = body;

  // Configuration is validated before any query runs. An unknown source or
  // section is a typo the teacher can fix, never a silently skipped feature.
  const configCheck = validateReportConfig({
    sources,
    sections: submittedSections,
    recipients: body.recipients,
  });
  if (!configCheck.ok) {
    return fail(400, configCheck.message, configCheck.code);
  }

  if (!studentId || !mongoose.isValidObjectId(studentId)) {
    return fail(400, "A valid studentId is required.");
  }
  const student = await Student.findById(studentId)
    .populate("school")
    .populate("currentClass")
    .populate("user", "email");
  if (!student) {
    return fail(404, "Student not found.");
  }

  const studentSchoolId = (student.school?._id || student.school)?.toString();
  if (studentSchoolId !== userSchoolId(req.user)) {
    return fail(403, "Not authorized to access this student.");
  }

  const canAccess = await ensureTeacherCanAccessStudent({ req, studentId });
  if (!canAccess) {
    return fail(403, "Not authorized to access this student.");
  }

  // A school-calendar period (academic year or a configured term) beats the
  // calendar presets; both stay available so older callers keep working.
  let range;
  try {
    if (academicYear || term) {
      if (!academicYear) {
        return fail(400, "Choose an academic year before choosing a term.", "MISSING_ACADEMIC_YEAR");
      }
      const gradebookConfig = await GradebookConfig.findOne({
        school: student.school._id,
        academicYear: String(academicYear).trim(),
        isActive: true,
      })
        .select("academicYear semesters")
        .lean();
      range = calculateAcademicPeriodRange({
        academicYear: String(academicYear).trim(),
        term,
        semesters: gradebookConfig?.semesters || [],
      });
    } else {
      range = calculateReportDateRange(reportType, dateRange);
    }
  } catch (rangeError) {
    return fail(400, rangeError.message);
  }

  // Report days belong to the school's clock, not the server's.
  const schoolTimeZone = resolveTimeZone(student.school?.timezone);
  const startDate = startOfDayInTimeZone(range.startDate, schoolTimeZone);
  const endDate = endOfDayInTimeZone(range.endDate, schoolTimeZone);
  const { period } = range;
  const effectiveReportType = range.reportType || reportType;
  const resolvedAcademicYear = range.academicYear || null;
  const resolvedTerm = range.term ?? null;

  // A submitted class must be one the student is actually enrolled in.
  const studentClassIds = [student.currentClass?._id, ...(student.enrolledClasses || [])]
    .filter(Boolean)
    .map(String);
  if (submittedClassId && !studentClassIds.includes(String(submittedClassId))) {
    return fail(400, "The selected class is not one of this student's enrolled classes.");
  }

  if (subjectId) {
    const validSubjectId = mongoose.isValidObjectId(subjectId);
    const subjectExists = validSubjectId
      ? await Subject.exists({ _id: subjectId, school: student.school._id })
      : null;
    if (!subjectExists) {
      return fail(400, "The selected subject does not belong to this school.", "INVALID_SUBJECT");
    }
  }

  // Explicit selection beats auto-resolution (class > teacher > school).
  const effectiveClassId = submittedClassId || student.currentClass?._id;
  let effectiveProfile;
  if (profileId) {
    effectiveProfile = await ReportProfile.findById(profileId);
    if (!effectiveProfile || !effectiveProfile.isActive) {
      return fail(400, "Selected profile not found or inactive.");
    }
    if (effectiveProfile.school.toString() !== userSchoolId(req.user)) {
      return fail(403, "Not authorized to use this profile.");
    }
    if (
      effectiveProfile.scope === "teacher" &&
      effectiveProfile.teacher?.toString() !== req.user._id.toString() &&
      !userIsAdmin(req.user)
    ) {
      return fail(403, "Not authorized to use this profile.");
    }
    if (
      effectiveProfile.scope === "class" &&
      effectiveClassId &&
      effectiveProfile.classId?.toString() !== String(effectiveClassId)
    ) {
      return fail(400, "This template belongs to a different class.");
    }
  } else {
    effectiveProfile = await ReportProfile.resolveEffective({
      schoolId: student.school._id,
      teacherId: req.user._id,
      classId: effectiveClassId,
    });
  }

  // Sources: undefined means "use profile default", empty means "intentionally none".
  const resolvedSources =
    sources !== undefined
      ? sources
      : effectiveProfile?.sources || undefined;

  if (Array.isArray(resolvedSources) && resolvedSources.length === 0) {
    return fail(400, "Select at least one data source. An empty selection would produce a report with no evidence.");
  }

  // The list is kept whole for the draft snapshot; only enabled ones are written.
  const requestedSections = submittedSections ?? effectiveProfile?.sections ?? null;

  // The standards engine is year-scoped. A school-calendar period names its
  // year; a calendar preset takes the year the period ends in.
  const reportAcademicYear = resolvedAcademicYear
    || inferAcademicYear(range.endDate, student.school?.settings?.academicYearStartMonth);

  const evidencePack = await buildEvidencePack({
    schoolId: student.school._id,
    studentId,
    startDate,
    endDate,
    classId: effectiveClassId,
    subjectId: subjectId || undefined,
    academicYear: reportAcademicYear,
    school: student.school,
    sources: resolvedSources,
    timeZone: schoolTimeZone,
  });

  return {
    student,
    evidencePack,
    resolvedSources,
    requestedSections,
    effectiveProfile,
    effectiveClassId,
    startDate,
    endDate,
    period,
    effectiveReportType,
    resolvedAcademicYear,
    resolvedTerm,
  };
};
