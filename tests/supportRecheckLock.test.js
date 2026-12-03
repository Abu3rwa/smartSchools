import test from "node:test";
import assert from "node:assert/strict";

import {
  supportPracticeIdFor,
  isSupportRecheckLocked,
  loadSupportLocks,
} from "../services/curriculumLoop/supportRecheckLock.js";

test("supportPracticeIdFor returns the practice id, or empty when unlinked", () => {
  assert.equal(supportPracticeIdFor({ supportLink: { unlockAfter: "practice-1" } }), "practice-1");
  assert.equal(supportPracticeIdFor({ supportLink: {} }), "");
  assert.equal(supportPracticeIdFor({}), "");
  assert.equal(supportPracticeIdFor(null), "");
});

test("a re-check stays locked until the practice session is completed", async () => {
  let filter = null;
  const pending = {
    PracticeSession: {
      exists: async (query) => {
        filter = query;
        return null;
      },
    },
  };

  const locked = await isSupportRecheckLocked({
    schoolId: "school-1",
    assignment: { supportLink: { unlockAfter: "practice-1" } },
    studentId: "student-1",
    models: pending,
  });

  assert.equal(locked, true);
  assert.deepEqual(filter, {
    school: "school-1",
    assignment: "practice-1",
    student: "student-1",
    status: "completed",
  });

  const completed = { PracticeSession: { exists: async () => ({ _id: "session-1" }) } };
  const stillLocked = await isSupportRecheckLocked({
    schoolId: "school-1",
    assignment: { supportLink: { unlockAfter: "practice-1" } },
    studentId: "student-1",
    models: completed,
  });
  assert.equal(stillLocked, false);
});

test("an assignment without a support link never queries and is never locked", async () => {
  const guard = {
    PracticeSession: {
      exists: async () => {
        throw new Error("should not query the session for a plain assignment");
      },
    },
  };

  const locked = await isSupportRecheckLocked({
    schoolId: "school-1",
    assignment: {},
    studentId: "student-1",
    models: guard,
  });
  assert.equal(locked, false);
});

test("loadSupportLocks batches one completed-session read for the whole page", async () => {
  let filter = null;
  const models = {
    PracticeSession: {
      find: (query) => {
        filter = query;
        return { select: () => ({ lean: async () => [{ assignment: "practice-1" }] }) };
      },
    },
  };

  const locks = await loadSupportLocks({
    schoolId: "school-1",
    studentId: "student-1",
    assignments: [
      { _id: "recheck-1", supportLink: { unlockAfter: "practice-1" } },
      { _id: "recheck-2", supportLink: { unlockAfter: "practice-2" } },
      { _id: "plain-1" },
    ],
    models,
  });

  assert.deepEqual(filter, {
    school: "school-1",
    student: "student-1",
    assignment: { $in: ["practice-1", "practice-2"] },
    status: "completed",
  });
  assert.deepEqual(locks.get("recheck-1"), { locked: false, practiceAssignmentId: "practice-1" });
  assert.deepEqual(locks.get("recheck-2"), { locked: true, practiceAssignmentId: "practice-2" });
  assert.equal(locks.has("plain-1"), false);
});

test("loadSupportLocks returns an empty map without querying when nothing is linked", async () => {
  const models = {
    PracticeSession: {
      find: () => {
        throw new Error("should not query when no assignment is linked");
      },
    },
  };

  const locks = await loadSupportLocks({
    schoolId: "school-1",
    studentId: "student-1",
    assignments: [{ _id: "plain-1" }],
    models,
  });

  assert.equal(locks.size, 0);
});
