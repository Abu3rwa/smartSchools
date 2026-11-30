import Standard from "../models/Standard.js";
import {
  GENERAL_STANDARD_CATEGORY,
  GRAMMAR_STANDARD_CATEGORY,
} from "../utils/assessmentKind.js";

/**
 * Assignments need a Standard anchor even when the teacher is not teaching one.
 * These standards stay inactive so the standards library and mastery reporting
 * ignore them; only the assignment link and the gradebook category matter.
 */
export const resolveHiddenStandardGrade = (classDoc) => {
  const parsedGrade = Math.trunc(Number(classDoc?.grade));
  return Number.isFinite(parsedGrade)
    ? Math.min(12, Math.max(1, parsedGrade))
    : 1;
};

export const buildHiddenStandardCode = ({ prefix, gradeLevel, subjectId }) => {
  const subjectPart = String(subjectId || "")
    .slice(-6)
    .toUpperCase();
  return `${prefix}-G${gradeLevel}-${subjectPart}`;
};

export const resolveOrCreateHiddenStandard = async ({
  schoolId,
  subjectId,
  classDoc,
  subjectDoc,
  userId,
  category,
  codePrefix,
  buildName,
  buildDescription,
}) => {
  const gradeLevel = resolveHiddenStandardGrade(classDoc);
  const existing = await Standard.findOne({
    school: schoolId,
    subject: subjectId,
    gradeLevel,
    category,
  }).sort({ updatedAt: -1 });

  if (existing) return existing;

  const code = buildHiddenStandardCode({
    prefix: codePrefix,
    gradeLevel,
    subjectId,
  });

  try {
    return await Standard.create({
      school: schoolId,
      code,
      name: buildName(gradeLevel),
      description: buildDescription({
        gradeLevel,
        subjectName: subjectDoc?.name || "English",
      }),
      subject: subjectId,
      gradeLevel,
      category,
      masteryThreshold: 80,
      masteryMinQuestions: 5,
      isActive: false,
      createdBy: userId,
    });
  } catch (error) {
    if (error?.code === 11000) {
      const conflictResolved = await Standard.findOne({
        school: schoolId,
        code,
      });
      if (conflictResolved) return conflictResolved;
    }
    throw error;
  }
};

export const resolveOrCreateGrammarStandard = (options) =>
  resolveOrCreateHiddenStandard({
    ...options,
    category: GRAMMAR_STANDARD_CATEGORY,
    codePrefix: "GRAMMAR",
    buildName: (gradeLevel) => `Grammar Assessment (Grade ${gradeLevel})`,
    buildDescription: ({ gradeLevel, subjectName }) =>
      `Internal grammar assessment mapping for ${subjectName} grade ${gradeLevel}.`,
  });

export const resolveOrCreateGeneralStandard = (options) =>
  resolveOrCreateHiddenStandard({
    ...options,
    category: GENERAL_STANDARD_CATEGORY,
    codePrefix: "GENERAL",
    buildName: (gradeLevel) => `General Test (Grade ${gradeLevel})`,
    buildDescription: ({ gradeLevel, subjectName }) =>
      `Internal general test mapping for ${subjectName} grade ${gradeLevel}; not tied to a curriculum standard.`,
  });
