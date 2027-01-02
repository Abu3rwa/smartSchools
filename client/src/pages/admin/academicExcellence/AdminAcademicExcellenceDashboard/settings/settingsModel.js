import { teachingStatusBandsProblem } from "../teachingStatusChecks.js";

// One description per setting: where it is stored, the values the server
// accepts and whether anything reads it yet. Ranges mirror
// utils/academicExcellenceSettings.js and utils/teachingStatusSettings.js.
export const ASSIGNMENT_TYPES = ["quiz", "test", "homework", "classwork", "project"];
export const SOURCE_KEYS = ["live_lesson", "in_app", "google_form", "homework", "classwork", "quiz"];

export const SECTION_IDS = ["overview", "version", "counts", "teaching", "report", "support", "advanced", "history"];

const EVIDENCE = "evidence";
const POLICY = "assessmentPolicy";
const BASIC = "teachingStatus.basic";
const ADVANCED = "teachingStatus.advanced";

const toggle = (path, extra = {}) => ({ path, kind: "toggle", ...extra });
const choice = (path, options, extra = {}) => ({ path, kind: "choice", options, ...extra });
const number = (path, min, max, extra = {}) => ({ path, kind: "number", min, max, step: 1, integer: true, ...extra });
const percent = (path, min, max, extra = {}) => number(path, min, max, { unit: "percent", integer: false, ...extra });

const sourceFields = (group, id, build) => Object.fromEntries(
  SOURCE_KEYS.map((source) => [`${id}.${source}`, { ...build(`${group}.${id}.${source}`), source, labelId: id }]),
);

const PERIODS = ["semester", "full_year"];

export const FIELDS = {
  useNewScoring: toggle("teachingStatus.useNewScoring"),

  ...Object.fromEntries(ASSIGNMENT_TYPES.map((type) => [
    `types.${type}`,
    choice(`${EVIDENCE}.assignmentTypes.${type}`, ["year_level", "teaching_only", "off"], {
      optionsId: "countMode", type, setsReportLevel: true,
    }),
  ])),
  liveLessons: choice(`${EVIDENCE}.liveLessons`, ["full", "teaching_only", "off"], { optionsId: "countMode", setsReportLevel: true }),
  readingLessons: toggle(`${EVIDENCE}.readingLessons`, { setsReportLevel: true }),
  gradebookMarks: toggle(`${EVIDENCE}.gradebookMarks`, { setsReportLevel: true }),
  ...sourceFields(BASIC, "sources", (path) => toggle(path)),
  ...sourceFields(BASIC, "reportSources", (path) => toggle(path, { unused: true })),
  ...sourceFields(ADVANCED, "sourceWeights", (path) => number(path, 0, 5, { step: 0.5, integer: false })),

  // Free practice is no source of its own and has no report-level switch.
  skillpathCounts: toggle(`${BASIC}.sources.skillpath`),
  skillpathWeight: number(`${ADVANCED}.sourceWeights.skillpath`, 0, 5, { step: 0.5, integer: false }),

  evidenceRule: choice(`${BASIC}.evidenceRule`, ["live_plus_assignment", "last_n_questions"]),
  minQuestions: number(`${BASIC}.minQuestions`, 1, 50, { unit: "questions" }),
  minSources: number(`${BASIC}.minSources`, 1, 5, { unit: "pieces" }),
  absentFromLive: choice(`${BASIC}.absentFromLive`, ["last_two_assignments", "early_read"]),
  teachingNotYet: percent(`${ADVANCED}.notYetPercent`, 1, 88),
  teachingMeets: percent(`${BASIC}.meetsPercent`, 51, 89),
  teachingExceeds: percent(`${ADVANCED}.exceedsPercent`, 52, 100),
  coverageMinPercent: percent(`${ADVANCED}.coverageMinPercent`, 1, 100, { integer: true }),
  scoreDisplay: choice(`${BASIC}.scoreDisplay`, ["scale_0_4", "percent"]),
  staleWeeks: number(`${BASIC}.staleWeeks`, 1, 52, { unit: "weeks" }),
  teacherViewDropdown: toggle(`${BASIC}.teacherViewDropdown.enabled`),
  teacherViewDefault: number(`${BASIC}.teacherViewDropdown.defaultSources`, 1, 5, { unit: "pieces" }),

  standardsPeriod: choice(`${BASIC}.standardsPeriod`, PERIODS, { optionsId: "standardsPeriod" }),

  levelCount: choice(`${POLICY}.levelCount`, [3, 4, 5], { setsReportLevel: true }),
  reportDeveloping: percent(`${POLICY}.developingPercent`, 40, 60, { setsReportLevel: true }),
  reportMeets: percent(`${POLICY}.meetsPercent`, 70, 90, { setsReportLevel: true }),
  aggregation: choice(`${POLICY}.aggregation`, ["latest", "decaying_average", "median_last_3"], { setsReportLevel: true }),
  // Stored as 0.5-0.8 and shown as 50-80%.
  latestWeight: percent(`${POLICY}.latestWeight`, 50, 80, { step: 5, storedScale: 100, setsReportLevel: true }),
  consistencyLevelJump: number(`${POLICY}.consistencyLevelJump`, 1, 4, { unit: "levels" }),

  reassessmentMax: number(`${POLICY}.reassessment.maxPerStandard`, 0, 10, { unit: "times" }),
  reassessmentScoring: choice(`${POLICY}.reassessment.scoring`, ["latest", "highest_of_last_two"], { setsReportLevel: true }),
  correctiveRequired: toggle(`${POLICY}.reassessment.correctiveRequired`),
  wholeClassMinAssessed: percent("reteach.wholeClassMinAssessedPercent", 1, 100, { integer: true }),
  wholeClassMinStudents: number("reteach.wholeClassMinStudents", 1, 50, { unit: "students" }),

  weightQuestionTypes: toggle(`${ADVANCED}.weightQuestionTypes`),
  preChecks: choice(`${ADVANCED}.preChecks`, ["ignore", "count"]),

  // Saved, but nothing in the app reads these yet.
  reportPeriod: choice(`${BASIC}.reportPeriod`, PERIODS, { optionsId: "period", unused: true }),
  reportMissingWork: choice(`${ADVANCED}.reportMissingWork`, ["left_out", "zero"], { unused: true }),
  reportNewerQuizzesWeighMore: toggle(`${ADVANCED}.reportNewerQuizzesWeighMore`, { unused: true }),
  requireProducedAnswer: toggle(`${ADVANCED}.requireProducedAnswer`, { unused: true }),
  untaggedWarning: toggle(`${ADVANCED}.untaggedWarning`, { unused: true }),
  manualOverride: toggle(`${ADVANCED}.manualOverride`, { unused: true }),
  aiPracticeReviewRequired: toggle(`${ADVANCED}.aiPracticeReviewRequired`, { unused: true }),
  roundCloseRule: choice(`${ADVANCED}.roundCloseRule`, ["everyone_meets", "share"], { unused: true }),
  roundCloseSharePercent: percent(`${ADVANCED}.roundCloseSharePercent`, 50, 100, { integer: true, unused: true }),
  roundsBeforeFlag: number(`${ADVANCED}.roundsBeforeFlag`, 1, 5, { unit: "rounds", unused: true }),
  flagReminderDays: number(`${ADVANCED}.flagReminderDays`, 1, 30, { unit: "days", unused: true }),
  escalateToCoordinator: toggle(`${ADVANCED}.escalateToCoordinator`, { unused: true }),
  escalateAfterDays: number(`${ADVANCED}.escalateAfterDays`, 1, 60, { unit: "days", unused: true }),
};

// The report source switches live in the sources table, not in this list.
export const UNUSED_FIELD_IDS = Object.keys(FIELDS)
  .filter((id) => FIELDS[id].unused && FIELDS[id].labelId !== "reportSources");

const SECTION_FIELDS = {
  version: ["useNewScoring"],
  teaching: [
    "evidenceRule", "minQuestions", "minSources", "absentFromLive", "teachingNotYet", "teachingMeets", "teachingExceeds",
    "scoreDisplay", "staleWeeks", "teacherViewDropdown", "teacherViewDefault", "coverageMinPercent",
  ],
  report: ["levelCount", "reportDeveloping", "reportMeets", "aggregation", "latestWeight", "consistencyLevelJump"],
  support: ["reassessmentMax", "reassessmentScoring", "correctiveRequired", "wholeClassMinAssessed", "wholeClassMinStudents"],
  advanced: ["weightQuestionTypes", "preChecks", ...UNUSED_FIELD_IDS],
};

// Everything else is about which work counts.
export const sectionOf = (id) => (
  Object.keys(SECTION_FIELDS).find((section) => SECTION_FIELDS[section].includes(id)) || "counts"
);

export const readPath = (source, path) => path.split(".").reduce(
  (value, key) => (value === null || value === undefined ? undefined : value[key]),
  source,
);

export const writePath = (source, path, value) => {
  const [key, ...rest] = path.split(".");
  return {
    ...(source || {}),
    [key]: rest.length > 0 ? writePath(source?.[key], rest.join("."), value) : value,
  };
};

export const fieldValue = (settings, id) => readPath(settings, FIELDS[id].path);

const roundTo = (value, places) => Math.round(value * 10 ** places) / 10 ** places;

// The number the form shows for a stored value, and back again.
export const toShown = (field, stored) => (
  field.storedScale && typeof stored === "number" ? roundTo(stored * field.storedScale, 2) : stored
);
export const toStored = (field, shown) => (
  field.storedScale && typeof shown === "number" ? roundTo(shown / field.storedScale, 4) : shown
);

export const changedFields = (saved, draft) => Object.keys(FIELDS)
  .map((id) => ({ id, from: fieldValue(saved, id), to: fieldValue(draft, id) }))
  .filter((change) => change.from !== change.to);

// Only the changed fields are sent; the server keeps every omitted value.
export const buildUpdate = (changes) => changes.reduce(
  (update, { id, to }) => writePath(update, FIELDS[id].path, to),
  {},
);

export const fieldError = (field, stored) => {
  if (field.kind !== "number") return null;
  if (typeof stored !== "number" || !Number.isFinite(stored)) return { key: "required" };
  const shown = toShown(field, stored);
  if (shown < field.min || shown > field.max) return { key: "range", values: { min: field.min, max: field.max } };
  if (field.integer && !Number.isInteger(shown)) return { key: "whole" };
  return null;
};

export const validateSettings = (settings) => {
  const errors = {};
  for (const [id, field] of Object.entries(FIELDS)) {
    const error = fieldError(field, readPath(settings, field.path));
    if (error) errors[id] = error;
  }
  if (errors.teachingNotYet || errors.teachingMeets || errors.teachingExceeds) return errors;

  const problem = teachingStatusBandsProblem(settings?.teachingStatus);
  if (problem?.scope === "school") {
    if (problem.notYet >= problem.meets) errors.teachingNotYet = { key: "belowMeets", values: { meets: problem.meets } };
    else errors.teachingExceeds = { key: "aboveMeets", values: { meets: problem.meets } };
  } else if (problem) {
    errors.teachingMeets = {
      key: "overrideOrder",
      values: { n: problem.index + 1, notYet: problem.notYet, meets: problem.meets, exceeds: problem.exceeds },
    };
  }
  return errors;
};

// Why a control does not apply right now. Its saved value is never cleared.
export const disabledReason = (settings, id) => {
  const value = (fieldId) => fieldValue(settings, fieldId);
  const field = FIELDS[id];
  if (id === "skillpathCounts" && value("useNewScoring") !== true) return "skillpathCounts";
  if (id === "skillpathWeight" && (value("useNewScoring") !== true || value("skillpathCounts") !== true)) return "skillpathWeight";
  if (id === "latestWeight" && value("aggregation") !== "decaying_average") return "latestWeight";
  if (id === "reassessmentScoring" && value("aggregation") !== "latest") return "reassessmentScoring";
  if (id === "minSources" && value("evidenceRule") === "last_n_questions") return "minSources";
  if (id === "teacherViewDefault" && value("teacherViewDropdown") === false) return "teacherViewDefault";
  if (id === "roundCloseSharePercent" && value("roundCloseRule") !== "share") return "roundCloseSharePercent";
  if (id === "escalateAfterDays" && value("escalateToCoordinator") !== true) return "escalateAfterDays";
  if (field.labelId === "sourceWeights" && value(`sources.${field.source}`) === false) return "sourceWeights";
  return null;
};

// What the admin must agree to before saving. Null when nothing visible to
// teachers or in reports is about to move.
export const saveEffects = (changes) => {
  const effects = [];
  const switched = changes.find((change) => change.id === "useNewScoring");
  if (switched) effects.push(switched.to ? "newScoringOn" : "newScoringOff");
  if (changes.some((change) => FIELDS[change.id].setsReportLevel)) effects.push("reportLevels");
  return effects;
};

export const reportBands = (settings) => {
  const developing = fieldValue(settings, "reportDeveloping");
  const meets = fieldValue(settings, "reportMeets");
  return [
    { key: "beginning", tone: "low", from: 0, to: developing },
    { key: "developing", tone: "mid", from: developing, to: meets },
    { key: "meets", tone: "good", from: meets, to: 100 },
  ];
};

export const teachingBands = (settings) => {
  const notYet = fieldValue(settings, "teachingNotYet");
  const meets = fieldValue(settings, "teachingMeets");
  const exceeds = fieldValue(settings, "teachingExceeds");
  return [
    { key: "notYet", tone: "low", from: 0, to: notYet },
    { key: "approaching", tone: "mid", from: notYet, to: meets },
    { key: "meets", tone: "good", from: meets, to: exceeds },
    { key: "exceeds", tone: "top", from: exceeds, to: 100 },
  ];
};

export const bandFor = (bands, score) => [...bands].reverse().find((band) => score >= band.from) || bands[0];

// The two Meets marks are separate settings, so one score can read
// differently in class and in the report. Gives an example score, or null.
export const meetsMismatch = (settings) => {
  const teaching = fieldValue(settings, "teachingMeets");
  const report = fieldValue(settings, "reportMeets");
  if (![teaching, report].every((value) => Number.isFinite(value)) || teaching === report) return null;
  const example = Math.max(Math.ceil(Math.min(teaching, report)), Math.floor((teaching + report) / 2));
  return { teaching, report, example, higher: teaching > report ? "teaching" : "report" };
};

export const countedWork = (settings) => {
  const items = [...ASSIGNMENT_TYPES.map((type) => `types.${type}`), "liveLessons"];
  const withMode = (...modes) => items.filter((id) => modes.includes(fieldValue(settings, id)));
  return { report: withMode("year_level", "full"), teachingOnly: withMode("teaching_only"), off: withMode("off") };
};

// A source switch can be on while the work behind it never arrives. These say
// what each row really covers today.
export const sourceNote = (settings, source) => {
  if (source === "live_lesson") return fieldValue(settings, "liveLessons") === "off" ? "liveOff" : null;
  if (source === "quiz") return fieldValue(settings, "gradebookMarks") === true ? "quiz" : "quizOff";
  return { in_app: "inApp", homework: "homework", classwork: "classwork" }[source] || null;
};

// History paths are stored without their group for the older settings.
const HISTORY_IDS = new Map(Object.entries(FIELDS).flatMap(([id, field]) => [
  [field.path, id],
  [field.path.replace(/^(evidence|assessmentPolicy)\./, ""), id],
]));

export const historyFieldId = (path) => HISTORY_IDS.get(path) || null;
