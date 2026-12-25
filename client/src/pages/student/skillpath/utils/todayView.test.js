import test from "node:test";
import assert from "node:assert/strict";
import { dueDay, goalPercent, joinParts, mixParts, openAssigned, weekDots } from "./todayView.js";

const t = (key, { count }) => `${count} ${key}`;

test("the line under today's practice leaves the empty parts out", () => {
  assert.deepEqual(mixParts({ again: 4, fresh: 4, before: 2 }, t), ["4 today.again", "4 today.fresh", "2 today.before"]);
  assert.deepEqual(mixParts({ again: 0, fresh: 10, before: 0 }, t), ["10 today.fresh"]);
  assert.equal(joinParts(["a", "b", "c"], "en"), "a, b, and c");
});

test("the week shows one mark for each day of the goal", () => {
  assert.deepEqual(weekDots({ days: 2, goal: 3 }), [true, true, false]);
  assert.deepEqual(weekDots({ days: 5, goal: 3 }), [true, true, true]);
});

test("older assigned work shows only while it can still be done", () => {
  const row = { _id: "1", pack: { title: "Set" }, itemCount: 8, attemptsLeft: 1, settings: { itemCount: 5 } };
  assert.deepEqual(openAssigned({ assignments: [row, { ...row, _id: "2", overdue: true }, { ...row, _id: "3", attemptsLeft: 0 }] }),
    [{ _id: "1", title: "Set", questions: 5, dueDate: null, assigned: true }]);
  assert.deepEqual(openAssigned(null), []);
});

test("a day this week is named, a later one gets its date", () => {
  const now = new Date("2026-12-21T10:00:00");
  assert.equal(dueDay("2026-12-24T10:00:00", "en", now), "Thursday");
  assert.equal(dueDay("2027-01-09T10:00:00", "en-GB", now), "9 January");
  assert.equal(dueDay(null, "en", now), "");
});

test("the class goal never shows more than full", () => {
  assert.equal(goalPercent({ answered: 700, goal: 600 }), 100);
  assert.equal(goalPercent({ answered: 1, goal: 0 }), 0);
});
