import test from "node:test";
import assert from "node:assert/strict";
import AssessmentPassage from "../models/AssessmentPassage.js";
import * as standardsCsv from "../client/src/utils/questionImportCsv.js";
import { buildInAppQuizQuestionCsvTemplate, parseInAppQuizQuestionCsv } from "../client/src/pages/assignments/AssignmentsPage/utils/inAppQuizQuestionCsv.js";
import { sanitizeInAppQuizQuestions } from "../services/inAppQuizService.js";
import { sanitizeImportedQuestions } from "../services/standardAssignmentService.js";
import { buildServedQuestion, presentQuestion } from "../services/practiceServing.js";
import { fillMissingPassages } from "../services/assessment/passageService.js";
import { parseQuestionCsv } from "../services/skillpath/questionCsv.js";

const serve = (stored) => buildServedQuestion({ stored, seed: "s:1" });
const show = (question) => presentQuestion(question, { assignmentId: "a", studentId: "s", number: 1 });

/** What a student must be able to see and use for each type. */
const assertPlayable = (stored) => {
  const question = serve(stored);
  const shown = show(question);
  const name = `${shown.questionType}: ${shown.questionText}`;
  assert.ok(shown.questionText, name);
  assert.ok(question.correctAnswer, name);
  if (/multiple/.test(shown.questionType)) {
    assert.ok(shown.options.length >= 2, name);
    const labels = shown.options.map((option) => option.label);
    question.correctAnswer.split("|").forEach((label) => assert.ok(labels.includes(label), name));
  }
  if (shown.questionType === "true_false") assert.equal(shown.options.length, 2, name);
  if (shown.questionType === "matching") assert.ok(shown.matchingColumns.terms.length >= 2, name);
  if (shown.questionType === "ordering") assert.ok(shown.orderingItems.length >= 2, name);
  if (shown.questionType === "fill_in_blank") assert.ok(shown.blankIds.length >= 1, name);
  if (stored.passageText) assert.equal(shown.passage.text, stored.passageText, name);
  return { question, shown };
};

test("every question in the in-app quiz sample file reaches the student", () => {
  const { questions, error } = sanitizeInAppQuizQuestions(parseInAppQuizQuestionCsv(buildInAppQuizQuestionCsvTemplate()));
  assert.ok(!error, error);
  assert.equal(new Set(questions.map((question) => question.questionType)).size, 8);
  questions.forEach(assertPlayable);
  assert.equal(questions.filter((question) => question.passageText).length, 2);
  assert.match(questions[0].explanation, /noun/);
});

test("every question in the standards sample file reaches the student", () => {
  const template = Object.entries(standardsCsv).find(([name]) => /template/i.test(name));
  const csv = typeof template[1] === "function" ? template[1]() : template[1];
  const { rows, fatal } = standardsCsv.parseQuestionImport(csv);
  assert.equal(fatal, null);
  assert.deepEqual(rows.flatMap((row) => row.errors), []);
  const { questions, error } = sanitizeImportedQuestions(rows.map((row) => row.question));
  assert.ok(!error, error);
  questions.forEach(assertPlayable);
});

const MESSY = [
  "Question,Type,Option A,Option B,Option C,Option D,Answer,passage_text",
  '"Which word is a noun?",Multiple Choice,run,table,,,table,',
  '"Which is right?",MCQ,the cat,The cat,,,B),',
  '"The sky is blue.",True/False,,,,,TRUE,',
  '"Tick the nouns.",Select all that apply,cat,run,dog,,"A, C",',
  '"The sky is ___.",Fill in the blank,,,,,blue,',
  '"Match them.",Matching,,,,,France = Paris|Japan = Tokyo,',
  '"What is 6 x 7?",Number,,,,,42,',
  '"Put in order.",Order,,,,,one>two>three,',
  '"Who stayed?",Short answer,,,,,the keeper~keeper,"The storm came.\n\nThe keeper stayed."',
].join("\n");

test("a file with everyday names for columns, types and answers works in both importers", () => {
  const fenced = `Here is your file:\n\`\`\`csv\n${MESSY}\n\`\`\``;
  const { rows, fatal } = standardsCsv.parseQuestionImport(fenced);
  assert.equal(fatal, null);
  assert.deepEqual(rows.flatMap((row) => row.errors), []);
  for (const { questions, error } of [
    sanitizeImportedQuestions(rows.map((row) => row.question)),
    sanitizeInAppQuizQuestions(parseInAppQuizQuestionCsv(fenced)),
  ]) {
    assert.ok(!error, error);
    const played = questions.map(assertPlayable);
    const rightText = ({ question }) => question.options.find((option) => option.label === question.correctAnswer).text;
    assert.equal(rightText(played[0]), "table");
    assert.equal(rightText(played[1]), "The cat");
    assert.equal(played[3].question.correctAnswer, "A|C");
    assert.match(played[8].shown.passage.text, /The keeper stayed/);
  }
});

test("two different texts under one id both stay, and a text that is too long is refused, not cut", () => {
  const row = (questionText, passageText) => ({ questionText, questionType: "true_false", correctAnswer: "True", passageId: "p", passageText });
  const both = sanitizeImportedQuestions([row("One.", "First text."), row("Two.", "Second text.")]);
  assert.deepEqual(both.questions.map((question) => question.passageText), ["First text.", "Second text."]);
  assert.ok(sanitizeImportedQuestions([row("One.", "a".repeat(12001))]).error);
});

test("questions saved in older ways can still be answered", () => {
  const options = ["red", "run", "blue"].map((text) => ({ text }));
  const cases = [
    [{ questionText: "Old", questionType: "mcq", options, correctAnswer: "A" }, "multiple_choice"],
    [{ questionText: "Old", questionType: "true_false", correctAnswer: "True" }, "true_false"],
    [{ questionText: "Old", questionType: "multiple_select", options, correctAnswer: "red, blue" }, "multiple_select"],
    [{ questionText: "Old", questionType: "matching", correctAnswer: "France::Paris|Japan::Tokyo" }, "matching"],
    [{ questionText: "Old", questionType: "ordering", correctAnswer: "one>two>three" }, "ordering"],
    [{ questionText: "The sky is ___.", questionType: "fill_in_blank", acceptableAnswers: ["blue"] }, "fill_in_blank"],
    [{ questionText: "Old", questionType: "numeric_response", correctAnswer: "42" }, "numeric_response"],
    [{ questionText: "Old", questionType: "essay", modelAnswer: "Because." }, "short_answer"],
  ];
  for (const [stored, type] of cases) assert.equal(assertPlayable(stored).shown.questionType, type);
  assert.equal(assertPlayable(cases[2][0]).question.correctAnswer, "A|C");
});

test("a choice question without its choices goes to the teacher instead of an empty page", () => {
  const { question, shown } = assertPlayable({ questionText: "Pick one", questionType: "multiple_choice", options: [], correctAnswer: "A" });
  assert.deepEqual([shown.questionType, question.gradingMode], ["short_answer", "conceptual"]);
});

test("a complete question is served as it was saved", () => {
  const stored = { questionText: "Is {{b1}} here?", questionType: "short_answer", correctAnswer: "yes", acceptableAnswers: ["yes"], gradingMode: "exact_match" };
  const { question, shown } = assertPlayable(stored);
  assert.deepEqual([question.correctAnswer, question.gradingMode], ["yes", "exact_match"]);
  assert.equal(shown.questionText, "Is _____ here?");
});

test("a question that only names its text gets it from the school's saved texts", async (t) => {
  let filter = null;
  t.mock.method(AssessmentPassage, "find", (query) => {
    filter = query;
    return { lean: async () => [{ _id: "64b0000000000000000000aa", assignment: "a", passageKey: "fox", title: "The Fox", text: "The fox ran." }] };
  });
  const filled = await fillMissingPassages({
    schoolId: "school", assignmentId: "a",
    questions: [{ passageId: "fox" }, { passageId: "own", passageText: "Mine." }, { passageId: "own" }, { passageId: "gone" }, {}],
  });
  assert.equal(filter.school, "school");
  assert.deepEqual(filled.map((question) => question.passageText), ["The fox ran.", "Mine.", "Mine.", undefined, undefined]);

  filter = null;
  await fillMissingPassages({ schoolId: "school", assignmentId: "a", questions: [{ passageText: "x" }, {}] });
  assert.equal(filter, null, "nothing is read when nothing is missing");
});

test("a SkillPath file may write the text after the first question that uses it", () => {
  const rows = parseQuestionCsv("prompt,option_a,option_b,correct_answer,passage_id,passage\nOne?,a,b,A,p,\nTwo?,a,b,A,p,The fox ran.");
  assert.deepEqual(rows.map((row) => row.passage), ["The fox ran.", "The fox ran."]);
});
