import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import SpellingRetestItem from "../models/SpellingRetestItem.js";
import SpellingWord from "../models/SpellingWord.js";
import { listSpellingRetests } from "../services/spellingReadService.js";

const query = (result) => ({
  sort() {
    return this;
  },
  limit() {
    return this;
  },
  select() {
    return this;
  },
  lean: async () => result,
});

test("waiting retests carry the meaning from the word list", async (t) => {
  const schoolId = new mongoose.Types.ObjectId();
  const giraffe = new mongoose.Types.ObjectId();
  const banana = new mongoose.Types.ObjectId();
  const removed = new mongoose.Types.ObjectId();
  const items = [
    { _id: 1, sourceWord: giraffe, wordSnapshot: "giraffe", dueAt: new Date() },
    { _id: 2, sourceWord: banana, wordSnapshot: "banana", dueAt: new Date() },
    { _id: 3, sourceWord: removed, wordSnapshot: "kangaroo", dueAt: new Date() },
  ];
  let wordFilter = null;
  t.mock.method(SpellingRetestItem, "find", () => query(items));
  t.mock.method(SpellingWord, "find", (filter) => {
    wordFilter = filter;
    return query([
      { _id: giraffe, definition: " a tall animal with a long neck " },
      { _id: banana, definition: "" },
    ]);
  });

  const result = await listSpellingRetests({ schoolId, studentId: new mongoose.Types.ObjectId() });

  assert.equal(String(wordFilter.school), String(schoolId));
  assert.deepEqual(wordFilter._id.$in.sort(), [giraffe, banana, removed].map(String).sort());
  assert.equal(result[0].definition, "a tall animal with a long neck");
  assert.equal("definition" in result[1], false, "an empty meaning is left out");
  assert.equal("definition" in result[2], false, "a word that is gone has no meaning");
  assert.equal(result[2].wordSnapshot, "kangaroo");
  assert.equal(result.length, 3);
});

test("no waiting retests means no word lookup", async (t) => {
  t.mock.method(SpellingRetestItem, "find", () => query([]));
  const wordFind = t.mock.method(SpellingWord, "find", () => query([]));
  const result = await listSpellingRetests({
    schoolId: new mongoose.Types.ObjectId(),
    studentId: new mongoose.Types.ObjectId(),
  });
  assert.deepEqual(result, []);
  assert.equal(wordFind.mock.callCount(), 0);
});
