import mongoose from "mongoose";
import Standard from "../models/Standard.js";

const isObjectId = (value) => mongoose.isValidObjectId(value);

/**
 * Collect the optional standard reference from each question. A manual picker
 * stores an ObjectId; a CSV column stores a standard code. Both shapes arrive
 * here so every question surface (in-app quiz, Google Form) resolves them the
 * same way.
 */
export const questionStandardRefs = (questions = []) => {
  const refs = [];
  (Array.isArray(questions) ? questions : []).forEach((question, index) => {
    const raw = question?.standard;
    const value = typeof raw === "string" ? raw.trim() : "";
    if (value) refs.push({ index, value });
  });
  return refs;
};

/**
 * Resolve standard references (ids or codes) to Standard ids inside the same
 * school, subject and grade. Grade is only relaxed when the caller passes none,
 * which no student-facing surface should do. Unresolved references are returned
 * so the caller can fail loudly with its own error type instead of dropping a tag.
 */
export const resolveQuestionStandards = async ({
  refs,
  schoolId,
  subjectId,
  gradeLevel,
  StandardModel = Standard,
}) => {
  const resolved = new Map();
  const unresolved = [];
  if (!Array.isArray(refs) || refs.length === 0) return { resolved, unresolved };

  const objectIds = refs.filter(({ value }) => isObjectId(value)).map(({ value }) => value);
  const codes = [...new Set(
    refs.filter(({ value }) => !isObjectId(value)).map(({ value }) => String(value).toUpperCase())
  )];

  const scope = { school: schoolId, subject: subjectId };
  if (gradeLevel !== undefined && gradeLevel !== null && gradeLevel !== "") {
    scope.gradeLevel = gradeLevel;
  }

  const matchedIds = new Set();
  const matchedCodes = new Map();
  if (objectIds.length > 0) {
    const docs = await StandardModel.find({ ...scope, _id: { $in: objectIds } })
      .select("_id")
      .lean();
    docs.forEach((doc) => matchedIds.add(String(doc._id)));
  }
  if (codes.length > 0) {
    const docs = await StandardModel.find({ ...scope, code: { $in: codes } })
      .select("_id code")
      .lean();
    docs.forEach((doc) => matchedCodes.set(String(doc.code).toUpperCase(), String(doc._id)));
  }

  refs.forEach(({ index, value }) => {
    const standardId = isObjectId(value)
      ? (matchedIds.has(value) ? value : "")
      : (matchedCodes.get(String(value).toUpperCase()) || "");
    if (standardId) resolved.set(index, standardId);
    else unresolved.push({ index, value });
  });

  return { resolved, unresolved };
};
