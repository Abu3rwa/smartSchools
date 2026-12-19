import assert from "node:assert/strict";
import test from "node:test";

const { default: LiveSession } = await import("../models/LiveSession.js");
const { default: LiveSessionEvent } = await import("../models/LiveSessionEvent.js");
const { appendLiveEvent, flushLiveEvents, queueLiveEvent } = await import("../services/liveLessonService.js");

test("queued answer events share one counter update and keep their order", async (t) => {
  const originals = { update: LiveSession.findOneAndUpdate, insert: LiveSessionEvent.insertMany };
  t.after(() => {
    LiveSession.findOneAndUpdate = originals.update;
    LiveSessionEvent.insertMany = originals.insert;
  });
  let counter = 10;
  const updates = [];
  const inserted = [];
  LiveSession.findOneAndUpdate = async (filter, update, options) => {
    updates.push({ update, options });
    counter += update.$inc.eventSeq;
    return { eventSeq: counter };
  };
  LiveSessionEvent.insertMany = async (rows) => {
    inserted.push(...rows);
    return rows;
  };
  const session = { _id: "s-batch", school: "school-1", startedAt: new Date(Date.now() - 1000) };
  for (let index = 0; index < 3; index += 1) {
    queueLiveEvent(session, "answer:submitted", { role: "student", userId: `u${index}` }, { studentId: `u${index}` });
  }
  await flushLiveEvents("s-batch");
  assert.equal(updates.length, 1);
  assert.deepEqual(updates[0].update, { $inc: { eventSeq: 3 } });
  assert.deepEqual(updates[0].options.projection, { eventSeq: 1 });
  assert.deepEqual(inserted.map((row) => [row.seq, row.payload.studentId]), [[11, "u0"], [12, "u1"], [13, "u2"]]);
  await flushLiveEvents("s-batch");
  assert.equal(updates.length, 1, "an empty flush writes nothing");
});

test("a logged event never marks the counter for a later save to overwrite", async (t) => {
  const originals = { update: LiveSession.findOneAndUpdate, create: LiveSessionEvent.create };
  t.after(() => {
    LiveSession.findOneAndUpdate = originals.update;
    LiveSessionEvent.create = originals.create;
  });
  LiveSession.findOneAndUpdate = async () => ({ eventSeq: 42 });
  LiveSessionEvent.create = async (row) => row;
  const session = LiveSession.hydrate({
    _id: "64b000000000000000000001",
    school: "64b000000000000000000002",
    status: "live",
    eventSeq: 7,
    startedAt: new Date(),
    createdAt: new Date(),
  });
  await appendLiveEvent(session, "slide:changed", { role: "teacher", userId: "t1" }, {});
  assert.equal(session.eventSeq, 42);
  assert.equal(session.isModified("eventSeq"), false);
});
