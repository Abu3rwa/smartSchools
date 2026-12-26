import test from "node:test";
import assert from "node:assert/strict";
import { doneOf, dueDay, firstSkills, goalPercent, joinParts, mixParts, openAssigned, questionsOf, questionsPath, statusChoices, weekDots } from "./todayView.js";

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

const skill = (_id, status, right = 0, again = 0) => ({ _id, status, right, again });

test("practise first shows Not yet, then Almost, and nothing else", () => {
  const skills = [skill("a", "strong"), skill("b", "almost"), skill("c", "new"), skill("d", "not_yet")];
  assert.deepEqual(firstSkills(skills).map((row) => row._id), ["d", "b"]);
  assert.deepEqual(firstSkills([skill("a", "strong"), skill("c", "new")]), []);
  assert.deepEqual(statusChoices(skills, (key) => key).map((row) => [row.key, row.count]), [["all", 4], ["not_yet", 1], ["almost", 1], ["new", 1], ["strong", 1]]);
  assert.equal(doneOf(skill("a", "almost", 2, 2)), 4);
});

test("questions to try again come first, then new ones, then right ones", () => {
  const questions = [["1", "right"], ["2", "new"], ["3", "again"], ["4", "new"]].map(([key, state]) => ({ key, state, skillId: "s" }));
  assert.deepEqual(questionsOf([...questions, { key: "9", state: "new", skillId: "x" }], "s").map((row) => row.key), ["3", "2", "4", "1"]);
  assert.equal(questionsPath({ subjectId: "e", skillId: "s" }), "/portal/skillpath/questions?subject=e&skill=s");
});
