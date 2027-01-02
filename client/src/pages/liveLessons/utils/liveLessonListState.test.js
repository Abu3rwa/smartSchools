import assert from "node:assert/strict";
import test from "node:test";
import { readListPreferences } from "./liveLessonListState.js";

const read = (stored) => {
  globalThis.window = { localStorage: { getItem: () => stored } };
  try {
    return readListPreferences("key");
  } finally {
    delete globalThis.window;
  }
};

test("lessons start at 10 rows and session history stays at 25", () => {
  for (const stored of [null, "not json"]) {
    const { lessons, sessions } = read(stored);
    assert.equal(lessons.pageSize, 10);
    assert.equal(sessions.pageSize, 25);
  }
});

test("the automatically saved 25 moves to 10 without losing other preferences", () => {
  const { lessons, sessions } = read(JSON.stringify({
    lessons: { pageSize: 25, view: "all", order: "az" },
    sessions: { pageSize: 25 },
  }));
  assert.equal(lessons.pageSize, 10);
  assert.equal(lessons.view, "all");
  assert.equal(lessons.order, "az");
  assert.equal(sessions.pageSize, 25);
});

test("a size the teacher chose is kept", () => {
  assert.equal(read(JSON.stringify({ lessons: { pageSize: 50 } })).lessons.pageSize, 50);
  assert.equal(
    read(JSON.stringify({ lessons: { pageSize: 25 }, lessonPageSizeDefault: 10 })).lessons.pageSize,
    25,
  );
});
