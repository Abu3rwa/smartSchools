import assert from "node:assert/strict";
import test from "node:test";
import { existsSync, readFileSync } from "node:fs";

import {
  FIELDS, SOURCE_KEYS, UNUSED_FIELD_IDS, bandFor, buildUpdate, changedFields, countedWork, disabledReason,
  fieldValue, historyFieldId, meetsMismatch, readPath, reportBands, saveEffects, sectionOf, sourceNote, teachingBands,
  toShown, toStored, validateSettings, writePath,
} from "./settingsModel.js";

const serverUtils = new URL("../../../../../../../utils/academicExcellenceSettings.js", import.meta.url);
const serverTeaching = new URL("../../../../../../../utils/teachingStatusSettings.js", import.meta.url);
const hasServer = existsSync(serverUtils);
const server = hasServer ? await import(serverUtils) : null;
const teaching = hasServer ? await import(serverTeaching) : null;

const saved = () => ({
  reteach: { wholeClassPercent: 50, wholeClassMinAssessedPercent: 50, wholeClassMinStudents: 3, individualMaxStudents: 3 },
  evidence: {
    assignmentTypes: { quiz: "year_level", test: "year_level", homework: "off", classwork: "teaching_only", project: "teaching_only" },
    liveLessons: "teaching_only",
    readingLessons: true,
    gradebookMarks: false,
  },
  assessmentPolicy: {
    levelCount: 4, meetsPercent: 80, developingPercent: 50, aggregation: "latest", latestWeight: 0.65, consistencyLevelJump: 2,
    sufficiency: { instructionalMinPoints: 3, reportedMinPoints: 6, reportedMinOccasions: 2 },
    reassessment: { maxPerStandard: 2, scoring: "latest", correctiveRequired: true },
  },
  teachingStatus: {
    useNewScoring: false,
    basic: {
      evidenceRule: "live_plus_assignment", minQuestions: 10, minSources: 2, teacherViewDropdown: { enabled: true, defaultSources: 2 },
      staleWeeks: 4, scoreDisplay: "scale_0_4", sources: { ...Object.fromEntries(SOURCE_KEYS.map((key) => [key, true])), skillpath: false },
      absentFromLive: "last_two_assignments", reportSources: Object.fromEntries(SOURCE_KEYS.map((key) => [key, key === "quiz"])),
      reportPeriod: "semester", meetsPercent: 75, standardsPeriod: "full_year",
    },
    advanced: {
      notYetPercent: 50, exceedsPercent: 90, sourceWeights: { ...Object.fromEntries(SOURCE_KEYS.map((key) => [key, 1])), skillpath: 0.5 },
      weightQuestionTypes: true, requireProducedAnswer: true, preChecks: "ignore", untaggedWarning: true, manualOverride: true,
      roundCloseRule: "everyone_meets", roundCloseSharePercent: 80, coverageMinPercent: 60, roundsBeforeFlag: 2, flagReminderDays: 3,
      escalateToCoordinator: false, escalateAfterDays: 7, aiPracticeReviewRequired: true, reportMissingWork: "left_out",
      reportNewerQuizzesWeighMore: false,
    },
    overrides: [],
  },
});
const edit = (settings, id, value) => writePath(settings, FIELDS[id].path, value);

test("load: every setting the old page had reads its saved value", () => {
  assert.equal(Object.keys(FIELDS).length, 68);
  for (const id of Object.keys(FIELDS)) assert.notEqual(fieldValue(saved(), id), undefined, id);
});

test("the form covers every stored setting that has no other owner", { skip: !hasServer }, () => {
  const stored = server.normalizeAcademicExcellenceSettings({});
  const leaves = [];
  const walk = (value, path) => {
    if (value && typeof value === "object" && !Array.isArray(value)) {
      Object.entries(value).forEach(([key, entry]) => walk(entry, path ? `${path}.${key}` : key));
    } else leaves.push(path);
  };
  walk(stored, "");
  const paths = new Set(Object.values(FIELDS).map((field) => field.path));
  const missing = leaves.filter((path) => !paths.has(path));
  assert.deepEqual(missing.sort(), [
    "assessmentPolicy.sufficiency.instructionalMinPoints",
    "assessmentPolicy.sufficiency.reportedMinOccasions",
    "assessmentPolicy.sufficiency.reportedMinPoints",
    "assessmentPolicyHistory",
    "reteach.individualMaxStudents",
    "reteach.wholeClassPercent",
    "teachingStatus.overrides",
  ]);
});

test("the form's ranges and choices are the ones the server keeps", { skip: !hasServer }, () => {
  const roundTrip = (id, value) => fieldValue(
    server.normalizeAcademicExcellenceSettings(edit(saved(), id, value)),
    id,
  );
  for (const [id, field] of Object.entries(FIELDS)) {
    if (["teachingNotYet", "teachingMeets", "teachingExceeds"].includes(id)) continue; // also bound by their order
    const values = field.kind === "toggle" ? [true, false]
      : field.kind === "choice" ? field.options
        : [toStored(field, field.min), toStored(field, field.max)];
    for (const value of values) assert.equal(roundTrip(id, value), value, `${id} ${value}`);
    if (field.kind === "number") {
      assert.notEqual(roundTrip(id, toStored(field, field.max + 1)), toStored(field, field.max + 1), `${id} above range`);
      assert.notEqual(roundTrip(id, toStored(field, field.min - 1)), toStored(field, field.min - 1), `${id} below range`);
    }
  }
});

test("saving without touching anything sends nothing", () => {
  assert.deepEqual(changedFields(saved(), saved()), []);
  assert.deepEqual(buildUpdate([]), {});
});

test("edit: only the changed fields are sent, at their stored path", () => {
  let draft = edit(saved(), "types.homework", "teaching_only");
  draft = edit(draft, "latestWeight", toStored(FIELDS.latestWeight, 70));
  const changes = changedFields(saved(), draft);
  assert.deepEqual(changes.map((change) => change.id), ["types.homework", "latestWeight"]);
  assert.deepEqual(buildUpdate(changes), {
    evidence: { assignmentTypes: { homework: "teaching_only" } },
    assessmentPolicy: { latestWeight: 0.7 },
  });
});

test("editing back to the saved value is no longer a change", () => {
  const draft = edit(edit(saved(), "minQuestions", 12), "minQuestions", 10);
  assert.deepEqual(changedFields(saved(), draft), []);
});

test("an edit never alters the saved settings, so discard can return to them", () => {
  const base = saved();
  edit(base, "sources.homework", false);
  assert.deepEqual(base, saved());
});

test("the server accepts the update and leaves the rest alone", { skip: !hasServer }, () => {
  const current = teaching.normalizeTeachingStatusSettings(saved().teachingStatus);
  const update = buildUpdate(changedFields(saved(), edit(saved(), "sources.homework", false)));
  assert.equal(teaching.validateTeachingStatusUpdate(update.teachingStatus, current), true);
  const next = teaching.mergeTeachingStatusUpdate(current, update.teachingStatus);
  assert.equal(next.basic.sources.homework, false);
  assert.deepEqual({ ...next, basic: { ...next.basic, sources: current.basic.sources } }, current);
});

test("the latest score weight shows as a percentage and stores as a share", () => {
  assert.equal(toShown(FIELDS.latestWeight, 0.65), 65);
  assert.equal(toStored(FIELDS.latestWeight, 65), 0.65);
});

test("validation: empty, out of range and part numbers are refused", () => {
  assert.deepEqual(validateSettings(saved()), {});
  assert.equal(validateSettings(edit(saved(), "minQuestions", "")).minQuestions.key, "required");
  assert.deepEqual(validateSettings(edit(saved(), "reportMeets", 95)).reportMeets, { key: "range", values: { min: 70, max: 90 } });
  assert.equal(validateSettings(edit(saved(), "minQuestions", 2.5)).minQuestions.key, "whole");
});

test("validation: teaching cut-offs must go up", () => {
  assert.equal(validateSettings(edit(saved(), "teachingNotYet", 80)).teachingNotYet.key, "belowMeets");
  assert.equal(validateSettings(edit(saved(), "teachingExceeds", 60)).teachingExceeds.key, "aboveMeets");
  const withOverride = writePath(saved(), "teachingStatus.overrides", [{ gradeLevel: "6", advanced: { notYetPercent: 80 } }]);
  assert.equal(validateSettings(withOverride).teachingMeets.key, "overrideOrder");
});

test("dependent settings are disabled with a reason and keep their value", () => {
  assert.equal(disabledReason(saved(), "latestWeight"), "latestWeight");
  const decaying = edit(saved(), "aggregation", "decaying_average");
  assert.equal(disabledReason(decaying, "latestWeight"), null);
  assert.equal(disabledReason(decaying, "reassessmentScoring"), "reassessmentScoring");
  assert.equal(fieldValue(decaying, "reassessmentScoring"), "latest");
  assert.equal(disabledReason(edit(saved(), "evidenceRule", "last_n_questions"), "minSources"), "minSources");
  assert.equal(disabledReason(edit(saved(), "sources.quiz", false), "sourceWeights.quiz"), "sourceWeights");
  assert.equal(disabledReason(edit(saved(), "teacherViewDropdown", false), "teacherViewDefault"), "teacherViewDefault");
});

test("saving asks first only when levels or the scoring version move", () => {
  const effects = (id, value) => saveEffects(changedFields(saved(), edit(saved(), id, value)));
  assert.deepEqual(effects("useNewScoring", true), ["newScoringOn"]);
  assert.deepEqual(effects("reportMeets", 85), ["reportLevels"]);
  assert.deepEqual(effects("staleWeeks", 6), []);
});

test("bands and the example score follow the cut-offs", () => {
  assert.equal(bandFor(teachingBands(saved()), 77).key, "meets");
  assert.equal(bandFor(reportBands(saved()), 77).key, "developing");
  assert.equal(bandFor(reportBands(saved()), 0).key, "beginning");
  assert.deepEqual(meetsMismatch(saved()), { teaching: 75, report: 80, example: 77, higher: "report" });
  assert.equal(meetsMismatch(edit(saved(), "reportMeets", 75)), null);
  assert.equal(meetsMismatch(edit(saved(), "reportMeets", 76)).example, 75);
});

test("the summary groups work by how it counts", () => {
  const work = countedWork(saved());
  assert.deepEqual(work.report, ["types.quiz", "types.test"]);
  assert.deepEqual(work.teachingOnly, ["types.classwork", "types.project", "liveLessons"]);
  assert.deepEqual(work.off, ["types.homework"]);
});

test("the reading switch can move report levels and stays out of the mode summary", () => {
  assert.equal(FIELDS.readingLessons.setsReportLevel, true);
  const work = countedWork(edit(saved(), "readingLessons", false));
  assert.deepEqual(work, countedWork(saved()));
});

test("each setting belongs to the section that shows it", () => {
  assert.equal(sectionOf("useNewScoring"), "version");
  assert.equal(sectionOf("types.quiz"), "counts");
  assert.equal(sectionOf("sourceWeights.quiz"), "counts");
  assert.equal(sectionOf("teachingMeets"), "teaching");
  assert.equal(sectionOf("reportMeets"), "report");
  assert.equal(sectionOf("flagReminderDays"), "advanced");
});

test("a source row says when no work reaches it", () => {
  assert.equal(sourceNote(saved(), "homework"), "homework");
  assert.equal(sourceNote(saved(), "quiz"), "quizOff");
  assert.equal(sourceNote(edit(saved(), "liveLessons", "off"), "live_lesson"), "liveOff");
});

test("history paths, old and new, find their setting", () => {
  assert.equal(historyFieldId("assignmentTypes.homework"), "types.homework");
  assert.equal(historyFieldId("reassessment.maxPerStandard"), "reassessmentMax");
  assert.equal(historyFieldId("meetsPercent"), "reportMeets");
  assert.equal(historyFieldId("teachingStatus.basic.meetsPercent"), "teachingMeets");
  assert.equal(historyFieldId("sufficiency.reportedMinPoints"), null);
});

test("every label, choice and note exists in English and Arabic", () => {
  for (const language of ["en", "ar"]) {
    const { settings } = JSON.parse(readFileSync(new URL(`../../../../../i18n/locales/${language}/curriculumLoop.json`, import.meta.url), "utf8"));
    for (const [id, field] of Object.entries(FIELDS)) {
      const labelPath = field.type ? `types.${field.type}` : `fields.${field.labelId || id}`;
      assert.ok(readPath(settings, labelPath), `${language} ${labelPath}`);
      if (field.source) assert.ok(settings.sources[field.source], `${language} ${field.source}`);
      for (const option of field.kind === "choice" ? field.options : []) {
        assert.ok(settings.options[field.optionsId || id]?.[option], `${language} ${id} ${option}`);
      }
      if (field.unit) assert.ok(settings.units[field.unit], `${language} unit ${field.unit}`);
    }
  }
  assert.ok(UNUSED_FIELD_IDS.length === 13);
});

test("free practice waits for the new scoring, then for its own switch, and has no report switch", () => {
  const off = saved();
  assert.equal(disabledReason(off, "skillpathCounts"), "skillpathCounts");
  assert.equal(disabledReason(off, "skillpathWeight"), "skillpathWeight");
  const scoring = edit(off, "useNewScoring", true);
  assert.equal(disabledReason(scoring, "skillpathCounts"), null);
  assert.equal(disabledReason(scoring, "skillpathWeight"), "skillpathWeight");
  const on = edit(scoring, "skillpathCounts", true);
  assert.equal(disabledReason(on, "skillpathWeight"), null);
  assert.equal(validateSettings(edit(on, "skillpathWeight", 5.5)).skillpathWeight.key, "range");
  assert.deepEqual(validateSettings(edit(on, "skillpathWeight", 1.5)), {});
  assert.deepEqual(buildUpdate(changedFields(scoring, on)), { teachingStatus: { basic: { sources: { skillpath: true } } } });
  assert.equal(SOURCE_KEYS.includes("skillpath"), false);
  assert.equal(Object.values(FIELDS).some((field) => field.path === "teachingStatus.basic.reportSources.skillpath"), false);
});
