import test from "node:test";
import assert from "node:assert/strict";
import { answerWords, fieldsOf, fixFor, groupByStandard, markRight, openForm, removeChoice, rightChoices, standardChoices } from "./questionForm.js";

const choice = { type: "multiple_choice", prompt: "Pick one.", options: ["go", "went", "gone"], answer: "B" };

test("an answer written as a letter, a number or the words marks the same choice", () => {
  for (const answer of ["B", "b", "2", "went", " Went "]) assert.deepEqual(rightChoices("multiple_choice", choice.options, answer), [1]);
  assert.deepEqual(rightChoices("multiple_choice", choice.options, "ran"), []);
  assert.deepEqual(rightChoices("multiple_select", choice.options, "go|C"), [0, 2]);
});

test("changing the words of the right choice keeps it right", () => {
  const form = openForm(choice);
  const next = { ...form, options: ["go", "walked", "gone"] };
  assert.equal(fieldsOf(next).answer, "walked");
  assert.equal(fieldsOf(markRight(next, 2)).answer, "gone");
});

test("taking a choice away never moves the right answer to another one", () => {
  const form = openForm(choice);
  assert.equal(fieldsOf(removeChoice(form, 0)).answer, "went");
  assert.equal(fieldsOf(removeChoice(form, 1)).answer, "");
  assert.deepEqual(fieldsOf({ ...form, options: ["", "went", "gone"] }).options, ["went", "gone"]);
  assert.equal(fieldsOf({ ...form, options: ["", "went", "gone"] }).answer, "went");
});

test("a choice that holds the sign between answers is named by its letter", () => {
  const form = openForm({ type: "multiple_select", prompt: "?", options: ["a|b", "c", "d"], answer: "A|c" });
  assert.equal(fieldsOf(form).answer, "A|c");
});

test("each waiting question gets the shortest fix", () => {
  const row = (kind, extra = {}) => ({ problems: [{ kind, code: "x" }], options: ["a", "b"], type: "multiple_choice", ...extra });
  assert.equal(fixFor(row("standard")), "standard");
  assert.equal(fixFor(row("answer")), "choice");
  assert.equal(fixFor(row("answer", { type: "true_false" })), "true_false");
  assert.equal(fixFor(row("answer", { type: "", options: [] })), "write");
  assert.equal(fixFor(row("answer", { type: "matching", options: [] })), "edit");
  assert.equal(fixFor(row("duplicate")), "duplicate");
  assert.equal(fixFor(row("question")), "edit");
});

test("the best match comes first, and ready questions are grouped by standard", () => {
  const standards = ["a", "b", "c"].map((_id) => ({ _id, name: _id }));
  assert.equal(standardChoices({ suggestedStandardId: "b" }, standards).best._id, "b");
  assert.equal(standardChoices({}, standards).best, null);
  assert.deepEqual(groupByStandard([{ standardId: "c" }, { standardId: "a" }, { standardId: "c" }], standards).map((group) => [group.standard._id, group.rows.length]), [["a", 1], ["c", 2]]);
});

test("the answer reads as words", () => {
  const t = (key) => key;
  assert.equal(answerWords(choice, t), "went");
  assert.equal(answerWords({ type: "true_false", answer: "true" }, t), "play.true");
  assert.equal(answerWords({ type: "matching", answer: "go::went|see::saw" }, t), "go = went, see = saw");
  assert.equal(answerWords({ type: "fill_in_blank", answer: "colour~color" }, t), "colour / color");
});

test("the instruction has its own box and is saved as the first line", () => {
  const form = openForm({ ...choice, prompt: "Choose the right word.\nShe ___ home." });
  assert.deepEqual([form.instruction, form.prompt], ["Choose the right word.", "She ___ home."]);
  assert.equal(fieldsOf(form).prompt, "Choose the right word.\nShe ___ home.");
  assert.equal(fieldsOf({ ...form, instruction: " " }).prompt, "She ___ home.");
  // An old question is not changed by opening and saving it.
  assert.deepEqual([openForm(choice).instruction, fieldsOf(openForm(choice)).prompt], ["", "Pick one."]);
});
