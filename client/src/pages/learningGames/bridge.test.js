import test from "node:test";
import assert from "node:assert/strict";

import {
  BRIDGE_VERSION,
  buildHostMessage,
  clampPercent,
  readGameMessage,
} from "./bridge.js";

const source = { name: "iframe-window" };

test("accepts a well-formed ready message from the iframe window", () => {
  const message = readGameMessage(
    { source, data: { lg: 1, type: "ready", payload: { bridge: 1 } } },
    source,
  );
  assert.deepEqual(message, { type: "ready", payload: { bridge: 1 } });
});

test("rejects messages from a foreign window", () => {
  const message = readGameMessage(
    {
      source: { name: "something-else" },
      data: { lg: 1, type: "progress", payload: {} },
    },
    source,
  );
  assert.equal(message, null);
});

test("rejects missing or wrong bridge marker", () => {
  assert.equal(
    readGameMessage({ source, data: { type: "ready", payload: {} } }, source),
    null,
  );
  assert.equal(
    readGameMessage({ source, data: { lg: 2, type: "ready", payload: {} } }, source),
    null,
  );
});

test("rejects unknown message types and non-object data", () => {
  assert.equal(
    readGameMessage({ source, data: { lg: 1, type: "give-me-a-grade" } }, source),
    null,
  );
  assert.equal(readGameMessage({ source, data: "text" }, source), null);
  assert.equal(readGameMessage(null, source), null);
});

test("payload defaults to an empty object", () => {
  assert.deepEqual(
    readGameMessage({ source, data: { lg: 1, type: "complete" } }, source),
    { type: "complete", payload: {} },
  );
});

test("host messages use the bridge marker", () => {
  assert.deepEqual(buildHostMessage("init", { language: "ar" }), {
    lg: BRIDGE_VERSION,
    type: "init",
    payload: { language: "ar" },
  });
});

test("percent is clamped into a whole 0-100 value", () => {
  assert.equal(clampPercent(57.4), 57);
  assert.equal(clampPercent(-9), 0);
  assert.equal(clampPercent(250), 100);
  assert.equal(clampPercent("nope"), 0);
});
