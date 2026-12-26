import assert from "node:assert/strict";
import test from "node:test";
import { numberedLines, numbersFirst, questionParts, splitPrompt } from "./questionParts.js";

const parts = (prompt) => Object.values(splitPrompt(prompt));

test("a line break always splits", () => {
  assert.deepEqual(parts("Read this.\nThe dog ran."), ["Read this.", "The dog ran."]);
  assert.deepEqual(parts("The boat\nsails<br>today"), ["The boat", "sails\ntoday"]);
});

test("one line is split after a question or an instruction, before a full sentence", () => {
  assert.deepEqual(parts("Is this sentence simple or compound? The rain stopped, and we went outside."),
    ["Is this sentence simple or compound?", "The rain stopped, and we went outside."]);
  assert.deepEqual(parts("Choose the right word. She ___ home."), ["Choose the right word.", "She ___ home."]);
  assert.deepEqual(parts("Read the sentence. Which word is a noun? The dog ran."), ["Read the sentence. Which word is a noun?", "The dog ran."]);
  assert.deepEqual(parts("Fix the sentence: my friend omar is ten"), ["Fix the sentence:", "my friend omar is ten"]);
  assert.deepEqual(parts("Find the noun. The <u>dog</u> ran."), ["Find the noun.", "The <u>dog</u> ran."]);
});

test("Arabic questions are split the same way", () => {
  assert.deepEqual(parts("اختر الكلمة الصحيحة. ذهب الولد إلى ___."), ["اختر الكلمة الصحيحة.", "ذهب الولد إلى ___."]);
  assert.deepEqual(parts("هل هذه جملة اسمية؟ الولد في المدرسة."), ["هل هذه جملة اسمية؟", "الولد في المدرسة."]);
  assert.deepEqual(parts("ذهب الولد إلى المدرسة. ثم عاد."), ["ذهب الولد إلى المدرسة. ثم عاد.", ""]);
});

test("an unsure question stays as it is", () => {
  for (const prompt of [
    'Choose the past tense of "write".',
    "Read the text. What is the main idea?",
    "Sami was hungry. He ate. What did he do?",
    "Readers like books. They read a lot.",
    "Which is right: a or b?",
    "Find the <u>verb. The dog</u> ran.",
    "Read about Mr. Hill"
  ]) assert.deepEqual(parts(prompt), [prompt, ""], prompt);
});

test("a question without an instruction gets simple words", () => {
  const of = (prompt, type) => { const found = questionParts({ prompt, type }); return [found.ask, found.instruction, found.body]; };
  assert.deepEqual(of("The plural of child is ___.", "fill_in_blank"), ["missingWord", "", "The plural of child is ___."]);
  assert.deepEqual(of("Nouns name things.", "true_false"), ["trueFalse", "", "Nouns name things."]);
  assert.deepEqual(of("Is run a verb?", "true_false"), ["", "Is run a verb?", ""]);
  // The blank the app adds after a whole question says nothing.
  assert.deepEqual(of("What is the past of go? ___", "fill_in_blank"), ["", "What is the past of go?", ""]);
});

test("numbers go in front of their sentences", () => {
  const lines = [{ number: 1, text: "The dog ran." }, { number: 2, text: "It was fast." }];
  assert.deepEqual(numberedLines("The dog ran. (1) It was fast. (2)"), lines);
  assert.deepEqual(numberedLines("(1) The dog ran. (2) It was fast."), lines);
  assert.deepEqual(numberedLines("1. The dog ran.\n2. It was fast."), lines);
  assert.equal(numberedLines("The dog ran (2) times and (5) more."), null);
  assert.deepEqual(numberedLines("ركض الولد. (1) ثم نام. (2)"), [{ number: 1, text: "ركض الولد." }, { number: 2, text: "ثم نام." }]);
  assert.equal(numbersFirst("The dog ran. (1) It was fast. (2)\n\nSee page (2)."), "(1) The dog ran. (2) It was fast.\n\nSee page (2).");
});
