import assert from "node:assert/strict";
import test from "node:test";

import HomeworkHelpSession from "../models/HomeworkHelpSession.js";
import {
  retentionDays,
  runHomeworkTranscriptPurgeJob
} from "../jobs/homeworkTranscriptPurgeJob.js";

test("the homework retention window defaults to 180 days", () => {
  assert.equal(retentionDays({}), 180);
  assert.equal(retentionDays({ HOMEWORK_TRANSCRIPT_RETENTION_DAYS: "30" }), 30);
  assert.equal(retentionDays({ HOMEWORK_TRANSCRIPT_RETENTION_DAYS: "nonsense" }), 180);
});

test("zero days turns the homework purge off", async (t) => {
  let writes = 0;
  t.mock.method(HomeworkHelpSession, "updateMany", async () => {
    writes += 1;
    return { modifiedCount: 1 };
  });

  const result = await runHomeworkTranscriptPurgeJob({
    env: { HOMEWORK_TRANSCRIPT_RETENTION_DAYS: "0" }
  });

  assert.deepEqual(result, { purged: 0, disabled: true });
  assert.equal(writes, 0);
});

test("old sessions lose their words but keep the record", async (t) => {
  const now = new Date("2026-11-29T00:00:00Z");
  let captured = null;
  t.mock.method(HomeworkHelpSession, "updateMany", async (filter, update) => {
    captured = { filter, update };
    return { modifiedCount: 4 };
  });

  const result = await runHomeworkTranscriptPurgeJob({ env: {}, now });

  assert.equal(result.purged, 4);
  assert.equal(captured.filter.purgedAt, null);
  assert.deepEqual(captured.filter.createdAt, {
    $lt: new Date("2026-06-02T00:00:00Z")
  });
  assert.deepEqual(captured.update, {
    $set: {
      "problems.$[].text": "",
      "messages.$[].text": "",
      purgedAt: now
    }
  });
});