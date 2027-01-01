/**
 * Several levels of the same reading, written by the teacher in the import CSV.
 *
 * They are stored in `simplifiedVersions`, like the older AI versions. The highest level
 * is also the reading's own passage, and that is how the two kinds are told apart: an AI
 * version never repeats the original passage word for word.
 */
import Class from "../models/Class.js";
import Student from "../models/Student.js";
import StudentReadingProfile from "../models/StudentReadingProfile.js";
import ReadingCompletion from "../models/ReadingCompletion.js";
import ReadingFluencyAttempt from "../models/ReadingFluencyAttempt.js";
import { vocabularyKey } from "./readingVocabulary.js";
import {
  READING_LEVEL_MIN_ANSWER_PERCENT,
  READING_LEVEL_MIN_FLUENCY_ACCURACY,
  READING_LEVEL_MIN_RESULTS,
} from "./readingLevelThresholds.js";

export const MIN_LEVEL = 1;
export const MAX_LEVEL = 12;
/** Only for a student with no measured level and no class. */
const FALLBACK_LEVEL = 8;
const MAX_PASSAGE_LENGTH = 200000;
const MAX_VOCABULARY = 30;
const MAX_SECTIONS = 100;

const fail = (message) => Object.assign(new Error(message), { statusCode: 400 });
const plain = (value) => (typeof value?.toObject === "function" ? value.toObject() : value);

export const trimPassage = (value) => String(value || "")
  .replace(/^(?:\r\n|\r|\n)+|(?:\r\n|\r|\n)+$/g, "");

/** True when the word or phrase stands in the passage by itself, not inside another word. */
export const passageHasTerm = (passage, term) => {
  const normalized = String(term || "").normalize("NFKC").toLocaleLowerCase().replace(/\s+/g, " ").trim();
  if (!normalized) return false;
  const escaped = normalized.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
  return new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}(?=$|[^\\p{L}\\p{N}])`, "u")
    .test(String(passage || "").normalize("NFKC").toLocaleLowerCase());
};

/** Word meanings for one passage; `place` names the passage in the error message. */
export const cleanVocabulary = (items, passage, place = "the passage") => {
  if (items !== undefined && !Array.isArray(items)) throw fail("vocabularySubstitutions must be a list.");
  const list = items || [];
  if (list.length > MAX_VOCABULARY) {
    throw fail(`A reading can include no more than ${MAX_VOCABULARY} vocabulary words.`);
  }
  return list.map((item, index) => {
    const original = String(item?.original || "").trim();
    const simple = String(item?.simple || "").trim();
    const definition = String(item?.definition || "").trim();
    if (!original || original.length > 200 || !definition || definition.length > 1000 || simple.length > 200) {
      throw fail(`Vocabulary item ${index + 1} must include a word or phrase (up to 200 characters) and a definition.`);
    }
    if (!passageHasTerm(passage, original)) {
      throw fail(`Vocabulary word "${original}" was not found in ${place}.`);
    }
    return { original, simple, definition };
  });
};

const cleanPassage = (value, level) => {
  const text = trimPassage(value);
  if (!text.trim() || text.length > MAX_PASSAGE_LENGTH) {
    throw fail(`Level ${level} needs a passage of up to 200,000 characters.`);
  }
  return text;
};

export const joinSections = (sections) => sections.map((section) => section.text).join("\n\n");

/** Ordered sections with their titles; `place` names the level in the error message. */
export const cleanSections = (items, place = "") => {
  if (items !== undefined && !Array.isArray(items)) throw fail("sections must be a list.");
  const list = items || [];
  if (list.length > MAX_SECTIONS) throw fail(`A reading can include no more than ${MAX_SECTIONS} sections.`);
  return list.map((section, index) => {
    const order = Number(section?.order);
    const title = String(section?.title || "").trim();
    const text = trimPassage(section?.text);
    if (!Number.isInteger(order) || order !== index + 1) {
      throw fail(`${place}Section orders must start at 1 and have no gaps.`);
    }
    if (!text.trim() || text.length > 50000 || title.length > 200) {
      throw fail(`${place}Section ${index + 1} needs text (up to 50,000 characters) and a title up to 200 characters.`);
    }
    return { order, title, text };
  });
};

/** One section without a title is plain text, which the editor always sends as a section. */
const sectionsToStore = (sections) => (sections.length === 1 && !sections[0].title
  ? []
  : sections.map(({ order, title, text }) => ({ order, title, text })));

/** A level's text and sections; the text may be left out when the sections hold it. */
const levelPassage = (item, level) => {
  const sections = cleanSections(item?.sections, `Level ${level}: `);
  const simplifiedText = cleanPassage(sections.length ? joinSections(sections) : item?.text, level);
  if (sections.length && item.text && trimPassage(item.text) !== simplifiedText) {
    throw fail(`Level ${level}: the text must match its sections.`);
  }
  return { simplifiedText, sections: sectionsToStore(sections) };
};

const assertDifferentPassages = (versions) => {
  const levelByText = new Map();
  for (const { targetLevel, simplifiedText } of versions) {
    if (levelByText.has(simplifiedText)) {
      throw fail(`Levels ${levelByText.get(simplifiedText)} and ${targetLevel} have the same passage.`);
    }
    levelByText.set(simplifiedText, targetLevel);
  }
};

/** The versions to store for the `levels` list of an imported reading. */
export const versionsFromLevels = (levels, { originalText, sections, vocabularySubstitutions }) => {
  if (levels === undefined || levels === null) return [];
  if (!Array.isArray(levels)) throw fail("levels must be a list.");
  if (levels.length === 0) return [];
  if (levels.length < 2) throw fail("Add at least two levels, or leave the level column out.");
  const seen = new Set();
  const versions = levels.map((item) => {
    const level = Number(item?.level);
    if (!Number.isInteger(level) || level < MIN_LEVEL || level > MAX_LEVEL) {
      throw fail(`Each level must be a whole number from ${MIN_LEVEL} to ${MAX_LEVEL}.`);
    }
    if (seen.has(level)) throw fail(`Level ${level} is in the list twice.`);
    seen.add(level);
    const passage = levelPassage(item, level);
    const { simplifiedText } = passage;
    return {
      targetLevel: level,
      ...passage,
      vocabularySubstitutions: cleanVocabulary(
        item.vocabularySubstitutions,
        simplifiedText,
        `the level ${level} passage`
      ),
      conceptsPreserved: [],
    };
  }).sort((a, b) => a.targetLevel - b.targetLevel);
  const highest = versions.at(-1);
  if (highest.simplifiedText !== originalText) {
    throw fail("The reading's own passage must be the highest level.");
  }
  highest.vocabularySubstitutions = vocabularySubstitutions;
  highest.sections = sectionsToStore(sections || []);
  assertDifferentPassages(versions);
  return versions;
};

/** The version that is the reading's own passage, or null when a teacher wrote no levels. */
export const mainVersionOf = (text) => (
  (text?.simplifiedVersions || []).find((version) => version.simplifiedText === text.originalText) || null
);

/**
 * The versions of a teacher-levelled reading after an edit. The edited passage replaces the
 * main level, `levelTexts` may replace others, and nothing else is lost. A word meaning
 * stays while its word is still in that level's passage.
 */
export const versionsAfterEdit = (reading, document, levelTexts) => {
  if (levelTexts !== undefined && !Array.isArray(levelTexts)) throw fail("levelTexts must be a list.");
  const main = mainVersionOf(reading);
  const edited = new Map((levelTexts || []).map((item) => [Number(item?.level), item]));
  const versions = [...reading.simplifiedVersions].map((stored) => {
    const version = plain(stored);
    if (stored === main) {
      return {
        ...version,
        simplifiedText: document.originalText,
        sections: sectionsToStore(document.sections || []),
        vocabularySubstitutions: document.vocabularySubstitutions,
      };
    }
    if (!edited.has(version.targetLevel)) return version;
    const passage = levelPassage(edited.get(version.targetLevel), version.targetLevel);
    return {
      ...version,
      ...passage,
      vocabularySubstitutions: (version.vocabularySubstitutions || [])
        .filter((item) => passageHasTerm(passage.simplifiedText, item.original)),
    };
  });
  assertDifferentPassages(versions);
  return versions;
};

/** The enriched words that stand in one level's passage, with the meaning written for that level. */
export const vocabularyForLevel = (enriched, version) => {
  const own = new Map((version.vocabularySubstitutions || [])
    .map((item) => [vocabularyKey(item.original), item]));
  return enriched
    .filter((item) => passageHasTerm(version.simplifiedText, item.original))
    .map((item) => {
      const written = own.get(vocabularyKey(item.original));
      return written
        ? { ...item, simple: written.simple || "", definition: written.definition || item.definition }
        : item;
    });
};

const classGradeOf = async (schoolId, studentId) => {
  const student = await Student.findOne({ _id: studentId, school: schoolId }).select("currentClass").lean();
  if (!student?.currentClass) return null;
  const classDoc = await Class.findOne({ _id: student.currentClass, school: schoolId }).select("grade").lean();
  const grade = Number(classDoc?.grade);
  return Number.isFinite(grade) && grade > 0 ? grade : null;
};

const averageOf = (values) => {
  const list = values.filter((value) => Number.isFinite(Number(value))).map(Number);
  if (!list.length) return null;
  return list.reduce((sum, value) => sum + value, 0) / list.length;
};

const completionScore = (row) => {
  const total = Number(row?.totalCount);
  if (!Number.isFinite(total) || total <= 0) return null;
  return (Number(row?.correctCount) / total) * 100;
};

const finiteLevel = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const level = Number(value);
  return Number.isFinite(level) ? level : null;
};

const mapLatestAttempts = (attempts) => {
  const latest = new Map();
  for (const row of attempts) {
    const level = finiteLevel(row?.level);
    if (level === null) continue;
    const key = `${String(row.assignment)}|${level}`;
    if (!latest.has(key)) latest.set(key, row);
  }
  return latest;
};

/**
 * Suggested level from the latest results at each level.
 * The "not enough data" state is reserved for students with fewer than three
 * graded results at every level they attempted.
 */
export const buildSuggestedLevelSummary = async ({ schoolId, studentId, levelsFilter = null }) => {
  const completionQuery = {
    school: schoolId,
    student: studentId,
    completedAt: { $ne: null },
  };
  if (Array.isArray(levelsFilter) && levelsFilter.length > 0) {
    completionQuery.level = { $in: levelsFilter };
  }
  const completions = await ReadingCompletion.find(completionQuery)
    .select("assignment level correctCount totalCount completedAt")
    .sort({ completedAt: -1 })
    .lean();
  if (!completions.length) {
    return {
      suggestedLevel: null,
      insufficientData: true,
      latest: { level: null, answersPercent: null, fluencyAccuracy: null, completedAt: null },
      levels: [],
    };
  }

  const assignmentIds = [...new Set(completions.map((row) => String(row.assignment)).filter(Boolean))];
  const levels = [...new Set(completions.map((row) => finiteLevel(row.level)).filter((value) => value !== null))];
  const attempts = assignmentIds.length && levels.length
    ? await ReadingFluencyAttempt.find({
      school: schoolId,
      student: studentId,
      assignment: { $in: assignmentIds },
      level: { $in: levels },
      status: "scored",
      counted: true,
    })
      .select("assignment level accuracy createdAt")
      .sort({ createdAt: -1 })
      .lean()
    : [];
  const latestAttemptByAssignmentLevel = mapLatestAttempts(attempts);

  const rowsByLevel = new Map();
  for (const completion of completions) {
    const level = finiteLevel(completion.level);
    if (level === null) continue;
    const answersPercent = completionScore(completion);
    if (answersPercent === null) continue;
    const key = `${String(completion.assignment)}|${level}`;
    const fluencyRow = latestAttemptByAssignmentLevel.get(key);
    const row = {
      completedAt: completion.completedAt,
      answersPercent,
      fluencyAccuracy: Number.isFinite(Number(fluencyRow?.accuracy))
        ? Number(fluencyRow.accuracy)
        : null,
    };
    const list = rowsByLevel.get(level) || [];
    list.push(row);
    rowsByLevel.set(level, list);
  }

  const latestCompletion = completions.find((row) => completionScore(row) !== null) || null;
  const latestLevel = finiteLevel(latestCompletion?.level);
  const latestScore = latestCompletion ? completionScore(latestCompletion) : null;
  const latestKey = latestCompletion && latestLevel !== null
    ? `${String(latestCompletion.assignment)}|${latestLevel}`
    : null;
  const latestAccuracy = latestKey ? latestAttemptByAssignmentLevel.get(latestKey)?.accuracy : null;

  const summaries = [...rowsByLevel.entries()]
    .map(([level, rows]) => {
      const sample = rows.slice(0, READING_LEVEL_MIN_RESULTS);
      const enoughResults = sample.length >= READING_LEVEL_MIN_RESULTS;
      const answersAverage = averageOf(sample.map((row) => row.answersPercent));
      const fluencyValues = sample
        .map((row) => row.fluencyAccuracy)
        .filter((value) => Number.isFinite(Number(value)))
        .map(Number);
      const usesFluency = fluencyValues.length > 0;
      const fluencyAverage = usesFluency ? averageOf(fluencyValues) : null;
      const eligible = Boolean(
        enoughResults
        && answersAverage !== null
        && answersAverage >= READING_LEVEL_MIN_ANSWER_PERCENT
        && (!usesFluency || (fluencyAverage !== null && fluencyAverage >= READING_LEVEL_MIN_FLUENCY_ACCURACY))
      );
      return {
        level,
        enoughResults,
        usesFluency,
        answersAverage: answersAverage === null ? null : Math.round(answersAverage * 10) / 10,
        fluencyAverage: fluencyAverage === null ? null : Math.round(fluencyAverage * 10) / 10,
        eligible,
      };
    })
    .sort((a, b) => a.level - b.level);

  const insufficientData = summaries.length === 0 || summaries.every((item) => !item.enoughResults);
  const eligibleLevels = summaries.filter((item) => item.eligible).map((item) => item.level);
  const suggestedLevel = insufficientData
    ? null
    : (eligibleLevels.length ? eligibleLevels[eligibleLevels.length - 1] : latestLevel);

  return {
    suggestedLevel,
    insufficientData,
    latest: {
      level: latestLevel,
      answersPercent: latestScore === null ? null : Math.round(latestScore * 10) / 10,
      fluencyAccuracy: Number.isFinite(Number(latestAccuracy)) ? Number(latestAccuracy) : null,
      completedAt: latestCompletion?.completedAt || null,
    },
    levels: summaries,
  };
};

/** The level a student opens first: manual setting, suggested level, or class grade. */
export const studentLevelFor = async ({ schoolId, studentId, text }) => {
  const profile = await StudentReadingProfile.findOne({ school: schoolId, student: studentId })
    .select("currentReadingLevel").lean();
  const measured = profile?.currentReadingLevel;
  if (measured !== null && measured !== undefined && Number.isFinite(Number(measured))) {
    return { level: Number(measured), isForStudent: true };
  }
  const levelTargets = (text?.simplifiedVersions || [])
    .map((version) => finiteLevel(version?.targetLevel))
    .filter((level) => level !== null);
  if (levelTargets.length) {
    const suggested = await buildSuggestedLevelSummary({
      schoolId,
      studentId,
      levelsFilter: levelTargets,
    });
    if (suggested.suggestedLevel !== null
      && suggested.suggestedLevel !== undefined
      && Number.isFinite(Number(suggested.suggestedLevel))) {
      return {
        level: Number(suggested.suggestedLevel),
        isForStudent: !suggested.insufficientData,
      };
    }
  }
  // A reading with one version has nothing to choose, so the class is not looked up.
  const grade = (text?.simplifiedVersions || []).length > 0
    ? await classGradeOf(schoolId, studentId)
    : null;
  return grade === null
    ? { level: FALLBACK_LEVEL, isForStudent: false }
    : { level: grade, isForStudent: true };
};
