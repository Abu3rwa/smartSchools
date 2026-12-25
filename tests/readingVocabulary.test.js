import assert from "node:assert/strict";
import test from "node:test";
import { mergeVocabularyEntries } from "../services/readingVocabulary.js";

const listed = {
  word: "Protest",
  normalizedWord: "protest",
  meaning: "a strong complaint",
  arabicMeaning: "يحتج",
  exampleSentence: "They held a protest."
};

test("the story's own meaning wins and the school list adds Arabic and an example", () => {
  const [entry] = mergeVocabularyEntries([listed], [
    { original: "protest", simple: "speak against", definition: "to show that you do not agree" }
  ]);
  assert.equal(entry.simple, "speak against");
  assert.equal(entry.definition, "to show that you do not agree");
  assert.equal(entry.arabicMeaning, "يحتج");
  assert.equal(entry.exampleSentence, "They held a protest.");
});

test("a word only in the school list keeps the school's meaning", () => {
  const [entry] = mergeVocabularyEntries([listed], []);
  assert.equal(entry.original, "Protest");
  assert.equal(entry.definition, "a strong complaint");
});

test("no example sentence is invented for a word the school list does not have", () => {
  const [entry] = mergeVocabularyEntries([], [{ original: "tax", simple: "money to pay", definition: "" }]);
  assert.deepEqual(entry, { original: "tax", simple: "money to pay", definition: "" });
  assert.equal(mergeVocabularyEntries([{ word: "tax", normalizedWord: "tax" }], [])[0].exampleSentence, "");
});

test("each word appears once", () => {
  const entries = mergeVocabularyEntries([listed], [
    { original: "Protest", simple: "one" },
    { original: "protest ", simple: "two" },
    { original: "" }
  ]);
  assert.equal(entries.length, 1);
  assert.equal(entries[0].simple, "one");
});
