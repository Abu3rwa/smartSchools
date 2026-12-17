import assert from "node:assert/strict";
import test from "node:test";

import { teachingStatusBandsProblem } from "./teachingStatusChecks.js";

test("the default cut-offs are in order", () => {
  assert.equal(teachingStatusBandsProblem({}), null);
  assert.equal(teachingStatusBandsProblem({ basic: { meetsPercent: 80 }, advanced: { notYetPercent: 60, exceedsPercent: 95 } }), null);
});

test("Meets at or below Not yet is refused", () => {
  const problem = teachingStatusBandsProblem({ basic: { meetsPercent: 50 }, advanced: { notYetPercent: 50 } });
  assert.equal(problem.scope, "school");
});

test("Exceeds at or below Meets is refused", () => {
  assert.equal(teachingStatusBandsProblem({ basic: { meetsPercent: 85 }, advanced: { exceedsPercent: 80 } }).scope, "school");
});

test("an override read over the school default must stay in order", () => {
  const problem = teachingStatusBandsProblem({
    overrides: [{ gradeLevel: "5", basic: { meetsPercent: 80 } }, { gradeLevel: "6", advanced: { notYetPercent: 80 } }]
  });
  assert.deepEqual(problem, { scope: "override", index: 1, notYet: 80, meets: 75, exceeds: 90 });
});
