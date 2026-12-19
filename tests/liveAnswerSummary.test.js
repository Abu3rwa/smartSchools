import assert from "node:assert/strict";
import test from "node:test";

import { buildLiveAnswerSummary, buildSlideOutline } from "../services/liveAnswerSummaryService.js";
import { applyStaffExtras, buildSharedState } from "../services/liveLessonService.js";

const mcqSlide = {
  _id: "slide-q",
  type: "content",
  speakerNotes: "Ask why C is wrong.",
  question: {
    kind: "mcq",
    prompt: "Which sentence is correct?",
    options: [{ id: "a", text: "She has finish." }, { id: "b", text: "They have visited." }, { id: "c", text: "He have eaten." }],
    correctOptionId: "b",
  },
};
const roster = [{ studentId: "s1" }, { studentId: "s2" }, { studentId: "s3" }, { studentId: "s4" }];

test("the answer summary counts answers per option, names who chose each, and lists who hasn't answered", () => {
  const summary = buildLiveAnswerSummary({
    slide: mcqSlide,
    roster,
    responses: [
      { studentId: "s1", selectedOptionId: "b", isCorrect: true },
      { studentId: "s2", selectedOptionId: "a", isCorrect: false, changeCount: 2 },
      { studentId: "s3", selectedOptionId: "b", isCorrect: true },
      { studentId: "outsider", selectedOptionId: "c", isCorrect: false },
    ],
  });
  assert.equal(summary.total, 4);
  assert.equal(summary.answered, 3);
  assert.equal(summary.correct, 2);
  assert.equal(summary.wrong, 1);
  assert.equal(summary.changed, 1);
  assert.deepEqual(summary.notAnswered, ["s4"]);
  const byId = Object.fromEntries(summary.options.map((option) => [option.id, option]));
  assert.deepEqual(byId.b.studentIds, ["s1", "s3"]);
  assert.equal(byId.b.correct, true);
  assert.equal(byId.a.count, 1);
  assert.equal(byId.c.count, 0, "a student outside the class is not counted");
  assert.equal(summary.students.find((row) => row.studentId === "s2").answer, "She has finish.");
});

test("multi-select counts each chosen option, and written answers stay pending", () => {
  const multi = buildLiveAnswerSummary({
    slide: {
      _id: "m",
      question: { kind: "multi_select", options: [{ id: "x", text: "gone" }, { id: "y", text: "went" }], correctOptionIds: ["x"] },
    },
    roster,
    responses: [{ studentId: "s1", response: ["x", "y"], isCorrect: false }],
  });
  assert.equal(multi.options.find((option) => option.id === "x").count, 1);
  assert.equal(multi.options.find((option) => option.id === "y").count, 1);
  assert.equal(multi.options.find((option) => option.id === "x").correct, true);

  const written = buildLiveAnswerSummary({
    slide: { _id: "w", question: { kind: "text", prompt: "Write two sentences." } },
    roster,
    responses: [{ studentId: "s1", text: "I have read.", isCorrect: null, grade: { status: "pending" } }],
  });
  assert.equal(written.pending, 1);
  assert.deepEqual(written.options, []);
  assert.equal(written.students[0].answer, "I have read.");
});

test("a levelled slide reports answers without option bars", () => {
  const summary = buildLiveAnswerSummary({
    slide: { ...mcqSlide, variants: [{ groupId: "g1", question: mcqSlide.question }] },
    roster,
    responses: [{ studentId: "s1", selectedOptionId: "b", isCorrect: true }],
    questionFor: () => mcqSlide.question,
  });
  assert.equal(summary.levelled, true);
  assert.deepEqual(summary.options, []);
  assert.equal(summary.answered, 1);
});

test("no summary on a slide without a question", () => {
  assert.equal(buildLiveAnswerSummary({ slide: { _id: "c" }, roster }), null);
});

test("the slide outline gives titles, question marks and a heading for HTML slides", () => {
  const outline = buildSlideOutline([
    { title: "Welcome" },
    { html: "<html><head><style>h1{color:red}</style></head><body><h1>Has or <b>have</b></h1><p>x</p></body></html>" },
    mcqSlide,
    {},
  ]);
  assert.deepEqual(outline.map((row) => row.title), ["Welcome", "Has or have", "Which sentence is correct?", "Slide 4"]);
  assert.deepEqual(outline.map((row) => row.question), [false, false, true, false]);
});

test("teachers get speaker notes and the outline; students get neither", () => {
  const session = {
    _id: "session-1",
    status: "live",
    currentSlideIndex: 0,
    revealedSlideIds: [],
    lessonSnapshot: { slides: [mcqSlide, { _id: "next", title: "Since and for" }] },
    allowAnswerChange: true,
    questionOpen: true,
    questionTimer: { slideId: "slide-q", endsAt: new Date("2030-01-01T00:00:00Z") },
  };
  const staff = applyStaffExtras(buildSharedState(session), [], null);
  assert.equal(staff.speakerNotes, "Ask why C is wrong.");
  assert.deepEqual(staff.slideOutline.map((row) => row.title), ["Which sentence is correct?", "Since and for"]);
  assert.equal(staff.answerSummary, null);
  assert.equal(staff.allowAnswerChange, true);
  assert.ok(staff.questionEndsAt);

  const student = buildSharedState(session, { groupId: null });
  assert.equal(student.outline, null);
  assert.equal(student.state.slide.speakerNotes, undefined);
  assert.equal(student.state.slideOutline, undefined);
  assert.equal(student.state.slide.question.correctOptionId, undefined);
});
