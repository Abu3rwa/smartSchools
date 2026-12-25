import test from "node:test";
import assert from "node:assert/strict";

import {
  supportPracticeIdFor,
  loadSupportLocks,
} from "../services/curriculumLoop/supportRecheckLock.js";

const student = { _id: "student-1", currentClass: { _id: "class-1" } };

const recheck = (id = "recheck-1", practiceId = "practice-1") => ({
  _id: id,
  supportLink: { unlockAfter: practiceId },
});

const practiceRow = (overrides = {}) => ({
  _id: "practice-1",
  title: "Practice: Conjunctions, prepositions, interjections",
  isActive: true,
  class: "class-1",
  students: ["student-1"],
  questionWorkflow: { status: "published" },
  practiceConfig: { questionLimit: 6 },
  ...overrides,
});

const session = (overrides = {}) => ({
  assignment: "practice-1",
  status: "active",
  questionsAnswered: 0,
  ...overrides,
});

// Both reads end in lean(); the filters are kept so scoping can be checked.
const buildModels = ({ sessions = [], practices = [] } = {}) => {
  const filters = { sessions: [], practices: [] };
  const reader = (rows, log) => ({
    find: (filter) => {
      log.push(filter);
      const chain = { select: () => chain, sort: () => chain, lean: async () => rows };
      return chain;
    },
  });
  return {
    filters,
    models: {
      PracticeSession: reader(sessions, filters.sessions),
      StandardAssignment: reader(practices, filters.practices),
    },
  };
};

const loadOne = async (data, studentRow = student) => {
  const { models } = buildModels(data);
  const locks = await loadSupportLocks({
    schoolId: "school-1",
    student: studentRow,
    assignments: [recheck()],
    models,
  });
  return locks.get("recheck-1");
};

test("supportPracticeIdFor returns the practice id, or empty when unlinked", () => {
  assert.equal(supportPracticeIdFor({ supportLink: { unlockAfter: "practice-1" } }), "practice-1");
  assert.equal(supportPracticeIdFor({ supportLink: {} }), "");
  assert.equal(supportPracticeIdFor({}), "");
  assert.equal(supportPracticeIdFor(null), "");
});

test("a practice that is not started is named with 0 of 6 done", async () => {
  assert.deepEqual(await loadOne({ practices: [practiceRow()] }), {
    locked: true,
    practiceAssignmentId: "practice-1",
    practice: {
      title: "Practice: Conjunctions, prepositions, interjections",
      questionsDone: 0,
      questionsTotal: 6,
      canOpen: true,
    },
  });
});

test("a started practice shows 4 of 6 from the latest active session", async () => {
  const lock = await loadOne({
    // Newest first, as the query sorts them.
    sessions: [session({ questionsAnswered: 4 }), session({ questionsAnswered: 1 })],
    practices: [practiceRow()],
  });

  assert.equal(lock.locked, true);
  assert.equal(lock.practice.questionsDone, 4);
  assert.equal(lock.practice.questionsTotal, 6);
});

test("only a completed session unlocks the check, and nothing more is sent", async () => {
  const { models, filters } = buildModels({
    sessions: [session({ questionsAnswered: 2 }), session({ status: "completed", questionsAnswered: 6 })],
  });
  const locks = await loadSupportLocks({
    schoolId: "school-1",
    student,
    assignments: [recheck()],
    models,
  });

  assert.deepEqual(locks.get("recheck-1"), { locked: false, practiceAssignmentId: "practice-1" });
  assert.equal(filters.practices.length, 0);

  // All six answered but the session is still open: the rule has not changed.
  const answered = await loadOne({
    sessions: [session({ questionsAnswered: 6 })],
    practices: [practiceRow()],
  });
  assert.equal(answered.locked, true);
});

test("the count never passes the total, and a practice without a limit has no total", async () => {
  const over = await loadOne({
    sessions: [session({ questionsAnswered: 9 })],
    practices: [practiceRow()],
  });
  assert.equal(over.practice.questionsDone, 6);

  const noLimit = await loadOne({
    sessions: [session({ questionsAnswered: 3 })],
    practices: [practiceRow({ practiceConfig: { questionLimit: null } })],
  });
  assert.equal(noLimit.practice.questionsTotal, null);
  assert.equal(noLimit.practice.questionsDone, 3);
});

test("a removed practice keeps the check locked and cannot be opened", async () => {
  const hidden = await loadOne({ practices: [practiceRow({ isActive: false })] });
  assert.equal(hidden.locked, true);
  assert.equal(hidden.practice.canOpen, false);

  const deleted = await loadOne({ practices: [] });
  assert.deepEqual(deleted, {
    locked: true,
    practiceAssignmentId: "practice-1",
    practice: { title: "", questionsDone: 0, questionsTotal: null, canOpen: false },
  });
});

test("a practice that is unpublished or outside its window cannot be opened", async () => {
  const day = 24 * 60 * 60 * 1000;
  const cases = [
    { questionWorkflow: { status: "draft" } },
    { practiceConfig: { questionLimit: 6, availability: { startAt: new Date(Date.now() + day) } } },
    { practiceConfig: { questionLimit: 6, availability: { endAt: new Date(Date.now() - day) } } },
  ];
  for (const overrides of cases) {
    const lock = await loadOne({ practices: [practiceRow(overrides)] });
    assert.equal(lock.locked, true);
    assert.equal(lock.practice.canOpen, false);
  }
});

test("a student who is not on the practice cannot open it", async () => {
  const named = await loadOne({ practices: [practiceRow({ students: ["student-2"] })] });
  assert.equal(named.locked, true);
  assert.equal(named.practice.canOpen, false);

  const otherClass = await loadOne({ practices: [practiceRow({ students: [], class: "class-2" })] });
  assert.equal(otherClass.practice.canOpen, false);
});

test("an empty students list means the whole class", async () => {
  const practices = [practiceRow({ students: [] })];
  assert.equal((await loadOne({ practices })).practice.canOpen, true);

  // The question request loads the class as a plain id, not a document.
  const lock = await loadOne({ practices }, { _id: "student-1", currentClass: "class-1" });
  assert.equal(lock.practice.canOpen, true);
});

test("every lock on the page shares one read of each kind, scoped to the school", async () => {
  const { models, filters } = buildModels({
    sessions: [session({ status: "completed" })],
    practices: [practiceRow({ _id: "practice-2", title: "Commas" })],
  });

  const locks = await loadSupportLocks({
    schoolId: "school-1",
    student,
    assignments: [
      recheck("recheck-1", "practice-1"),
      recheck("recheck-2", "practice-2"),
      recheck("recheck-3", "practice-2"),
      { _id: "plain-1" },
    ],
    models,
  });

  assert.deepEqual(filters.sessions, [{
    school: "school-1",
    student: "student-1",
    assignment: { $in: ["practice-1", "practice-2"] },
    status: { $in: ["completed", "active"] },
  }]);
  assert.deepEqual(filters.practices, [{
    _id: { $in: ["practice-2"] },
    school: "school-1",
  }]);
  assert.equal(locks.get("recheck-1").locked, false);
  assert.equal(locks.get("recheck-2").practice.title, "Commas");
  assert.equal(locks.get("recheck-3").practice.title, "Commas");
  assert.equal(locks.has("plain-1"), false);
});

test("nothing is read when no check is linked to a practice", async () => {
  const { models, filters } = buildModels();
  const locks = await loadSupportLocks({
    schoolId: "school-1",
    student,
    assignments: [{ _id: "plain-1" }, { _id: "plain-2", supportLink: { unlockAfter: null } }],
    models,
  });

  assert.equal(locks.size, 0);
  assert.deepEqual(filters, { sessions: [], practices: [] });
});
