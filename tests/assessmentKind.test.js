import assert from "node:assert/strict";
import test from "node:test";
import {
  ASSESSMENT_KIND,
  GENERAL_STANDARD_CATEGORY,
  GRAMMAR_STANDARD_CATEGORY,
  deriveAssessmentKind,
} from "../utils/assessmentKind.js";

const standardWith = (category) => ({ _id: "std-1", category });

test("a plain practice assignment is standards practice", () => {
  assert.equal(deriveAssessmentKind({ practiceConfig: { sessionType: "practice" } }), ASSESSMENT_KIND.STANDARDS_PRACTICE);
});

test("a standards assessment is a standards test", () => {
  assert.equal(
    deriveAssessmentKind({ practiceConfig: { sessionType: "assessment" }, standard: standardWith("reading") }),
    ASSESSMENT_KIND.STANDARDS_TEST,
  );
});

test("the general-assessment category wins over the session type", () => {
  assert.equal(
    deriveAssessmentKind(
      { practiceConfig: { sessionType: "assessment" } },
      standardWith(GENERAL_STANDARD_CATEGORY),
    ),
    ASSESSMENT_KIND.GENERAL_TEST,
  );
  // even a practice-mode row on the hidden standard is a general test
  assert.equal(
    deriveAssessmentKind({ practiceConfig: { sessionType: "practice" } }, standardWith(GENERAL_STANDARD_CATEGORY)),
    ASSESSMENT_KIND.GENERAL_TEST,
  );
});

test("the grammar-assessment category is a grammar test", () => {
  assert.equal(
    deriveAssessmentKind({ practiceConfig: { sessionType: "assessment" } }, standardWith(GRAMMAR_STANDARD_CATEGORY)),
    ASSESSMENT_KIND.GRAMMAR_TEST,
  );
});

test("legacy enableGrammarLeveling still resolves to a grammar test", () => {
  assert.equal(
    deriveAssessmentKind({ practiceConfig: { enableGrammarLeveling: true, sessionType: "practice" } }),
    ASSESSMENT_KIND.GRAMMAR_TEST,
  );
});

test("a legacy generalTest flag resolves to a general test", () => {
  assert.equal(
    deriveAssessmentKind({ generalTest: true, practiceConfig: { sessionType: "assessment" } }),
    ASSESSMENT_KIND.GENERAL_TEST,
  );
});

test("the category is matched case-insensitively and read from either argument", () => {
  assert.equal(
    deriveAssessmentKind({ standard: standardWith("GENERAL_ASSESSMENT") }),
    ASSESSMENT_KIND.GENERAL_TEST,
  );
  assert.equal(
    deriveAssessmentKind({ practiceConfig: { sessionType: "assessment" }, standard: standardWith("Grammar_Assessment") }),
    ASSESSMENT_KIND.GRAMMAR_TEST,
  );
});

test("a missing assignment or standard does not throw", () => {
  assert.equal(deriveAssessmentKind(), ASSESSMENT_KIND.STANDARDS_PRACTICE);
  assert.equal(deriveAssessmentKind({}), ASSESSMENT_KIND.STANDARDS_PRACTICE);
  assert.equal(deriveAssessmentKind({ practiceConfig: null }), ASSESSMENT_KIND.STANDARDS_PRACTICE);
});