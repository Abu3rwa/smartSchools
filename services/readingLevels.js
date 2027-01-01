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
import { vocabularyKey } from "./readingVocabulary.js";

export const MIN_LEVEL = 1;
export const MAX_LEVEL = 12;
/** Only for a student with no measured level and no class. */
const FALLBACK_LEVEL = 8;
const MAX_PASSAGE_LENGTH = 200000;
const MAX_VOCABULARY = 30;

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
export const versionsFromLevels = (levels, { originalText, vocabularySubstitutions }) => {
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
    const simplifiedText = cleanPassage(item.text, level);
    return {
      targetLevel: level,
      simplifiedText,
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
  const edited = new Map((levelTexts || []).map((item) => [Number(item?.level), item?.text]));
  const versions = [...reading.simplifiedVersions].map((stored) => {
    const version = plain(stored);
    if (stored === main) {
      return {
        ...version,
        simplifiedText: document.originalText,
        vocabularySubstitutions: document.vocabularySubstitutions,
      };
    }
    if (!edited.has(version.targetLevel)) return version;
    const simplifiedText = cleanPassage(edited.get(version.targetLevel), version.targetLevel);
    return {
      ...version,
      simplifiedText,
      vocabularySubstitutions: (version.vocabularySubstitutions || [])
        .filter((item) => passageHasTerm(simplifiedText, item.original)),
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

/** The level a student opens first: their measured level, or the grade of their class. */
export const studentLevelFor = async ({ schoolId, studentId, text }) => {
  const profile = await StudentReadingProfile.findOne({ school: schoolId, student: studentId })
    .select("currentReadingLevel").lean();
  const measured = profile?.currentReadingLevel;
  if (measured !== null && measured !== undefined && Number.isFinite(Number(measured))) {
    return { level: Number(measured), isForStudent: true };
  }
  // A reading with one version has nothing to choose, so the class is not looked up.
  const grade = (text?.simplifiedVersions || []).length > 0
    ? await classGradeOf(schoolId, studentId)
    : null;
  return grade === null
    ? { level: FALLBACK_LEVEL, isForStudent: false }
    : { level: grade, isForStudent: true };
};
