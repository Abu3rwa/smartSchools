import test from "node:test";
import assert from "node:assert/strict";

import { pickMatch } from "../../../../utils/matchSwap.js";
import {
  answerIsReady,
  emptyAnswer,
  encodeAnswer,
  encodeMatchingResponse,
  encodeMultiSelectResponse,
  encodeOrderingResponse,
  expectedTextFor,
  matchSelections,
  matchingComplete,
  moveItem,
  normalizeWireType,
  toggleId
} from "./skillpathResponses.js";

test("normalizeWireType maps legacy wire names to canonical types", () => {
  assert.equal(normalizeWireType("mcq"), "multiple_choice");
  assert.equal(normalizeWireType("fill_blank"), "fill_in_blank");
  assert.equal(normalizeWireType("matching"), "matching");
  assert.equal(normalizeWireType("ordering"), "ordering");
});

test("encodeMultiSelectResponse joins unique ids with the pair separator", () => {
  assert.equal(encodeMultiSelectResponse(["a", "c", "a"]), "a|c");
  assert.equal(encodeMultiSelectResponse([]), "");
  assert.equal(encodeMultiSelectResponse([" b ", ""]), "b");
});

test("encodeMatchingResponse follows the left column order and skips empty slots", () => {
  const encoded = encodeMatchingResponse(
    ["cat", "dog", "cow"],
    { dog: "كلب", cat: "قطة" }
  );
  assert.equal(encoded, "cat::قطة|dog::كلب");
  assert.equal(encodeMatchingResponse(["cat"], {}), "");
});

test("encodeOrderingResponse joins ids with the order separator", () => {
  assert.equal(encodeOrderingResponse(["o2", "o1", "o3"]), "o2>o1>o3");
  assert.equal(encodeOrderingResponse([]), "");
});

test("toggleId adds and removes without mutating the original list", () => {
  const start = ["a"];
  const added = toggleId(start, "b");
  assert.deepEqual(added, ["a", "b"]);
  assert.deepEqual(start, ["a"]);
  assert.deepEqual(toggleId(added, "a"), ["b"]);
});

test("moveItem reorders and clamps out-of-range targets", () => {
  assert.deepEqual(moveItem(["a", "b", "c"], 0, 2), ["b", "c", "a"]);
  assert.deepEqual(moveItem(["a", "b", "c"], 2, 0), ["c", "a", "b"]);
  assert.deepEqual(moveItem(["a", "b", "c"], 0, 9), ["b", "c", "a"]);
  assert.deepEqual(moveItem(["a", "b", "c"], 1, 1), ["a", "b", "c"]);
});

test("matchingComplete requires every left slot to be filled", () => {
  assert.equal(matchingComplete(["a", "b"], { a: "x", b: "y" }), true);
  assert.equal(matchingComplete(["a", "b"], { a: "x" }), false);
  assert.equal(matchingComplete([], {}), false);
  assert.equal(matchingComplete(["a"], { a: "  " }), false);
});

test("expectedTextFor resolves mcq option ids to text and passes other types through", () => {
  const mcq = { type: "mcq", options: [{ id: "a", text: "unhappy" }] };
  assert.equal(expectedTextFor(mcq, "a"), "unhappy");
  assert.equal(expectedTextFor(mcq, "zz"), "zz");
  assert.equal(expectedTextFor({ type: "matching" }, "cat = قطة"), "cat = قطة");
  assert.equal(expectedTextFor({ type: "numeric_response" }, "3/4"), "3/4");
});

test("each kind of question starts empty, waits until it is filled in, and is sent as one line", () => {
  const matching = { type: "matching", matchingLefts: ["go", "see"] };
  assert.equal(answerIsReady(matching, { go: "went" }), false);
  assert.equal(encodeAnswer(matching, { see: "saw", go: "went" }), "go::went|see::saw");
  const ordering = { type: "ordering", orderingItems: [{ id: "x" }, { id: "y" }] };
  assert.deepEqual(emptyAnswer(ordering), ["x", "y"]);
  assert.equal(encodeAnswer(ordering, ["y", "x"]), "y>x");
  assert.equal(answerIsReady({ type: "mcq" }, emptyAnswer({ type: "mcq" })), false);
  assert.equal(answerIsReady({ type: "multiple_select" }, []), false);
  assert.equal(encodeAnswer({ type: "fill_blank" }, "  went "), "went");
});

test("matched rows leave out cleared ones, and a swap keeps the wire format in question order", () => {
  assert.deepEqual([...matchSelections({ run: "runs", jump: "" })], [["run", "runs"]]);
  assert.equal(matchSelections("").size, 0);
  const swapped = Object.fromEntries(pickMatch(matchSelections({ enjoy: "jumps", jump: "enjoys" }), "jump", "jumps"));
  assert.equal(encodeMatchingResponse(["enjoy", "jump"], swapped), "enjoy::enjoys|jump::jumps");
});
