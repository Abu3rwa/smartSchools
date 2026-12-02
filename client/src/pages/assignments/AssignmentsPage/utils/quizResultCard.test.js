import test from "node:test";
import assert from "node:assert/strict";
import {
  buildQuizResultCard,
  canBuildQuizResultCard,
  hasArabicScript,
  quizResultCardFileName,
  wrapTextLines,
} from "./quizResultCard.js";

const assignment = {
  title: "Bonds to 100, Adding and Subtracting 10s - Quiz",
  class: { name: "Grade 3-R" },
  subject: { name: "Mathematics" },
};

test("a card carries the score, percent, names and both dates", () => {
  const card = buildQuizResultCard({
    student: { fullName: "Ruvan Alhaj", arabicName: " روفان " },
    assignment,
    marks: 16,
    maxMarks: 25,
    date: "2026-12-01T10:00:00.000Z",
  });

  assert.equal(card.studentName, "Ruvan Alhaj");
  assert.equal(card.arabicName, "روفان");
  assert.equal(card.className, "Grade 3-R");
  assert.equal(card.subjectName, "Mathematics");
  assert.equal(card.quizTitle, assignment.title);
  assert.equal(card.score, "16");
  assert.equal(card.maxScore, "25");
  assert.equal(card.percent, "64%");
  assert.equal(card.progress, 0.64);
  assert.equal(card.dateEn, "1 December 2026");
  assert.ok(hasArabicScript(card.dateAr));
  assert.equal(card.fileName, "Ruvan-Alhaj-Bonds-to-100-Adding-and-Subtracting-10s.png");
});

test("a card without an Arabic name or full name still builds", () => {
  const card = buildQuizResultCard({
    student: { firstName: "Baheej", lastName: "Alhaj" },
    assignment: { title: "Quiz" },
    marks: "64.705",
    maxMarks: 100,
  });

  assert.equal(card.studentName, "Baheej Alhaj");
  assert.equal(card.arabicName, "");
  assert.equal(card.className, "");
  assert.equal(card.score, "64.71");
  assert.equal(card.percent, "65%");
});

test("only a final score within range can become a card", () => {
  assert.equal(canBuildQuizResultCard({ marks: 16, maxMarks: 25 }), true);
  assert.equal(canBuildQuizResultCard({ marks: 0, maxMarks: 25 }), true);
  assert.equal(canBuildQuizResultCard({ marks: "", maxMarks: 25 }), false);
  assert.equal(canBuildQuizResultCard({ marks: null, maxMarks: 25 }), false);
  assert.equal(canBuildQuizResultCard({ marks: 26, maxMarks: 25 }), false);
  assert.equal(canBuildQuizResultCard({ marks: 5, maxMarks: 0 }), false);
  assert.throws(
    () => buildQuizResultCard({ student: {}, assignment, marks: null, maxMarks: 25 }),
    /needs_final_score/,
  );
});

test("file names keep only safe characters", () => {
  assert.equal(
    quizResultCardFileName({ studentName: "روفان", quizTitle: "اختبار" }),
    "quiz-result.png",
  );
  assert.equal(
    quizResultCardFileName({ studentName: "Zoë O'Neil", quizTitle: "Unit 2: Fractions" }),
    "Zoe-O-Neil-Unit-2-Fractions.png",
  );
});

// One unit of width per character keeps the wrapping maths easy to follow.
const measure = (text) => text.length;

test("text wraps by word and fits each line", () => {
  assert.deepEqual(
    wrapTextLines({ text: "Bonds to 100 adding tens", maxWidth: 12, maxLines: 3, measure }),
    ["Bonds to 100", "adding tens"],
  );
});

test("text that does not fit ends with an ellipsis on the last line", () => {
  const lines = wrapTextLines({
    text: "one two three four five six seven",
    maxWidth: 9,
    maxLines: 2,
    measure,
  });
  assert.equal(lines.length, 2);
  assert.equal(lines[0], "one two");
  assert.ok(lines[1].endsWith("…"));
  assert.ok(lines.every((line) => measure(line) <= 9));
});

test("a single word longer than a line is shortened", () => {
  const [line] = wrapTextLines({ text: "Supercalifragilistic", maxWidth: 8, maxLines: 1, measure });
  assert.ok(line.endsWith("…"));
  assert.ok(measure(line) <= 8);
});

test("Arabic script is detected", () => {
  assert.equal(hasArabicScript("روفان"), true);
  assert.equal(hasArabicScript("Ruvan"), false);
});
