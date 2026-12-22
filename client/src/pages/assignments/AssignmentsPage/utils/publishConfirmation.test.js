import test from "node:test";
import assert from "node:assert/strict";
import {
  buildPublishConfirmation,
  getPublishLabelKey,
} from "./publishConfirmation.js";

const t = (key, values) => (values ? `${key}(${values.course})` : key);
const classroomPost = { course: "English 5", email: "teacher@example.com" };

test("the publish button names the audience only when notices are on", () => {
  const label = (notifyOnAssign, notifyAudience) =>
    getPublishLabelKey({ notifyOnAssign, notifyAudience });
  assert.equal(label(true, "students"), "assignments:drawer.publishNotify.students");
  assert.equal(label(true, "parents"), "assignments:drawer.publishNotify.parents");
  assert.equal(label(true, undefined), "assignments:drawer.publishNotify.both");
  assert.equal(label(false, "both"), "assignments:drawer.publishAssignment");
});

test("publishing with notices asks once for the chosen audience", () => {
  assert.equal(
    buildPublishConfirmation({
      t,
      publishing: true,
      notifyOnAssign: true,
      notifyAudience: "parents",
    }),
    "assignments:publishConfirm.parents",
  );
});

test("notices and Google Classroom share one question", () => {
  assert.equal(
    buildPublishConfirmation({
      t,
      publishing: true,
      notifyOnAssign: true,
      notifyAudience: "both",
      classroomPost,
    }),
    "assignments:publishConfirm.both\n\nassignments:publishConfirm.classroom(English 5)",
  );
});

test("without notices only the Google Classroom question remains", () => {
  const classroomOnly = "assignments:classroom.confirmPost(English 5)";
  assert.equal(
    buildPublishConfirmation({ t, publishing: true, notifyOnAssign: false, classroomPost }),
    classroomOnly,
  );
  assert.equal(
    buildPublishConfirmation({ t, publishing: false, notifyOnAssign: true, classroomPost }),
    classroomOnly,
  );
});

test("saving a draft or publishing quietly asks nothing", () => {
  assert.equal(buildPublishConfirmation({ t, publishing: false, notifyOnAssign: true }), "");
  assert.equal(buildPublishConfirmation({ t, publishing: true, notifyOnAssign: false }), "");
});
