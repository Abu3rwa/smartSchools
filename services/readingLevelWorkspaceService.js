import mongoose from "mongoose";
import Class from "../models/Class.js";
import Student from "../models/Student.js";
import StudentReadingProfile from "../models/StudentReadingProfile.js";
import {
  MAX_LEVEL,
  MIN_LEVEL,
  buildSuggestedLevelSummary,
} from "./readingLevels.js";
import {
  READING_LEVEL_MIN_ANSWER_PERCENT,
  READING_LEVEL_MIN_FLUENCY_ACCURACY,
  READING_LEVEL_MIN_RESULTS,
} from "./readingLevelThresholds.js";
import { getTeacherClassIds, getTeacherProfile } from "../helpers/teacherScoping.js";

const fail = (message, statusCode = 400, code = "READING_LEVELS_ERROR") => Object.assign(
  new Error(message),
  { statusCode, code },
);

const idOf = (value) => String(value || "");

const classNameOf = (row) => [row?.name, row?.grade, row?.section]
  .filter((part) => String(part || "").trim())
  .join(" • ");

const finiteLevel = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const level = Number(value);
  return Number.isFinite(level) ? level : null;
};

const teacherClassIdsFor = async ({ userId, isAdmin }) => {
  if (isAdmin) return null;
  const teacher = await getTeacherProfile(userId);
  if (!teacher) {
    throw fail("You can only manage reading levels for your own classes.", 403, "READING_LEVELS_FORBIDDEN");
  }
  const classIds = await getTeacherClassIds(teacher._id, teacher);
  return classIds.map((value) => String(value));
};

const ensureClassAccess = ({ classId, allowedClassIds, isAdmin }) => {
  if (isAdmin) return;
  if (!allowedClassIds?.includes(String(classId))) {
    throw fail("You can only access students in your own classes.", 403, "READING_LEVELS_FORBIDDEN");
  }
};

const studentInClassScope = (student, allowedClassIds) => {
  if (!Array.isArray(allowedClassIds)) return true;
  const ids = [
    student?.currentClass,
    ...(student?.enrolledClasses || []),
  ].filter(Boolean).map(String);
  return ids.some((id) => allowedClassIds.includes(id));
};

const historyOf = (profile) => (profile?.levelHistory || [])
  .map((entry) => ({
    changedAt: entry?.changedAt || null,
    level: finiteLevel(entry?.toLevel),
    mode: entry?.mode === "manual" ? "manual" : "auto",
  }))
  .sort((left, right) => (
    new Date(left.changedAt || 0).getTime() - new Date(right.changedAt || 0).getTime()
  ));

const studentNameOf = (student) => [student.firstName, student.lastName]
  .filter(Boolean)
  .join(" ")
  .trim();

export async function getClassLevelReport({
  schoolId,
  classId,
  userId,
  isAdmin = false,
  academicYear = null,
}) {
  if (!mongoose.isValidObjectId(classId)) {
    throw fail("Choose a valid class.", 400, "INVALID_ID");
  }
  const allowedClassIds = await teacherClassIdsFor({ userId, isAdmin });
  ensureClassAccess({ classId, allowedClassIds, isAdmin });

  const classDoc = await Class.findOne({ _id: classId, school: schoolId })
    .select("name grade section")
    .lean();
  if (!classDoc) throw fail("That class could not be found.", 404, "READING_LEVELS_CLASS_NOT_FOUND");

  const studentQuery = {
    school: schoolId,
    $or: [{ currentClass: classId }, { enrolledClasses: classId }],
  };
  if (academicYear) studentQuery.academicYear = academicYear;
  const students = await Student.find(studentQuery)
    .select("_id firstName lastName currentClass enrolledClasses")
    .sort({ firstName: 1, lastName: 1 })
    .lean();
  const scopedStudents = Array.isArray(allowedClassIds)
    ? students.filter((student) => studentInClassScope(student, allowedClassIds))
    : students;
  const studentIds = scopedStudents.map((student) => student._id);
  const profiles = studentIds.length
    ? await StudentReadingProfile.find({
      school: schoolId,
      student: { $in: studentIds },
    }).select("student currentReadingLevel levelHistory updatedAt").lean()
    : [];
  const profileByStudent = new Map(profiles.map((profile) => [idOf(profile.student), profile]));

  const rows = await Promise.all(scopedStudents.map(async (student) => {
    const profile = profileByStudent.get(idOf(student._id)) || null;
    const manualLevel = finiteLevel(profile?.currentReadingLevel);
    const suggested = await buildSuggestedLevelSummary({
      schoolId,
      studentId: student._id,
    });
    const currentLevel = manualLevel !== null ? manualLevel : finiteLevel(suggested.suggestedLevel);
    return {
      id: idOf(student._id),
      name: studentNameOf(student),
      currentLevel,
      mode: manualLevel !== null ? "manual" : "auto",
      suggestedLevel: finiteLevel(suggested.suggestedLevel),
      suggestedStatus: suggested.insufficientData ? "not_enough_results" : "ready",
      lastAccuracy: suggested.latest.fluencyAccuracy,
      lastAnswersScore: suggested.latest.answersPercent,
      lastCompletedAt: suggested.latest.completedAt || null,
      history: historyOf(profile),
    };
  }));

  const distribution = new Map();
  for (const row of rows) {
    const key = row.currentLevel === null ? "none" : String(row.currentLevel);
    distribution.set(key, (distribution.get(key) || 0) + 1);
  }
  const distributionRows = [...distribution.entries()]
    .map(([level, count]) => ({
      level: level === "none" ? null : Number(level),
      count,
    }))
    .sort((left, right) => {
      if (left.level === null) return 1;
      if (right.level === null) return -1;
      return left.level - right.level;
    });

  return {
    class: {
      id: idOf(classDoc._id),
      name: classNameOf(classDoc),
      grade: classDoc.grade || null,
      section: classDoc.section || "",
    },
    thresholds: {
      minResults: READING_LEVEL_MIN_RESULTS,
      minFluencyAccuracy: READING_LEVEL_MIN_FLUENCY_ACCURACY,
      minAnswerPercent: READING_LEVEL_MIN_ANSWER_PERCENT,
    },
    distribution: distributionRows,
    students: rows,
  };
}

export async function updateStudentReadingLevel({
  schoolId,
  studentId,
  userId,
  isAdmin = false,
  mode,
  level,
  academicYear = null,
}) {
  if (!mongoose.isValidObjectId(studentId)) {
    throw fail("Choose a valid student.", 400, "INVALID_ID");
  }
  const normalizedMode = String(mode || "").trim().toLowerCase();
  if (!["manual", "auto"].includes(normalizedMode)) {
    throw fail("mode must be manual or auto.", 400, "READING_LEVELS_INVALID_MODE");
  }
  const nextLevel = normalizedMode === "manual" ? Number(level) : null;
  if (normalizedMode === "manual" && (!Number.isInteger(nextLevel) || nextLevel < MIN_LEVEL || nextLevel > MAX_LEVEL)) {
    throw fail(
      `Manual level must be a whole number from ${MIN_LEVEL} to ${MAX_LEVEL}.`,
      400,
      "READING_LEVELS_INVALID_LEVEL",
    );
  }

  const studentQuery = { _id: studentId, school: schoolId };
  if (academicYear) studentQuery.academicYear = academicYear;
  const student = await Student.findOne(studentQuery)
    .select("_id currentClass enrolledClasses")
    .lean();
  if (!student) throw fail("That student could not be found.", 404, "READING_LEVELS_STUDENT_NOT_FOUND");

  const allowedClassIds = await teacherClassIdsFor({ userId, isAdmin });
  if (!studentInClassScope(student, allowedClassIds)) {
    throw fail("You can only change levels for students in your own classes.", 403, "READING_LEVELS_FORBIDDEN");
  }

  const existing = await StudentReadingProfile.findOne({
    school: schoolId,
    student: student._id,
  }).select("currentReadingLevel").lean();
  const fromLevel = finiteLevel(existing?.currentReadingLevel);
  const toLevel = normalizedMode === "manual" ? nextLevel : null;

  const profile = await StudentReadingProfile.findOneAndUpdate(
    { school: schoolId, student: student._id },
    {
      $set: { currentReadingLevel: toLevel },
      $push: {
        levelHistory: {
          changedAt: new Date(),
          fromLevel,
          toLevel,
          mode: normalizedMode,
          changedBy: userId,
        },
      },
      $setOnInsert: { school: schoolId, student: student._id },
    },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  ).lean();

  const suggested = await buildSuggestedLevelSummary({
    schoolId,
    studentId: student._id,
  });
  return {
    studentId: idOf(student._id),
    mode: toLevel === null ? "auto" : "manual",
    currentLevel: finiteLevel(profile?.currentReadingLevel),
    suggestedLevel: finiteLevel(suggested.suggestedLevel),
    suggestedStatus: suggested.insufficientData ? "not_enough_results" : "ready",
  };
}
