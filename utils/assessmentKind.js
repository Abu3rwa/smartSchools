export const ASSESSMENT_KIND = {
  STANDARDS_PRACTICE: "standards_practice",
  STANDARDS_TEST: "standards_test",
  GENERAL_TEST: "general_test",
  GRAMMAR_TEST: "grammar_test",
};

export const GENERAL_STANDARD_CATEGORY = "general_assessment";
export const GRAMMAR_STANDARD_CATEGORY = "grammar_assessment";

// One derivation for every surface: category wins, then the practice mode.
export const deriveAssessmentKind = (assignment, standard) => {
  const resolvedStandard = standard || assignment?.standard || null;
  const category = String(resolvedStandard?.category || "").toLowerCase();

  if (
    category === GRAMMAR_STANDARD_CATEGORY ||
    assignment?.practiceConfig?.enableGrammarLeveling
  ) {
    return ASSESSMENT_KIND.GRAMMAR_TEST;
  }
  if (category === GENERAL_STANDARD_CATEGORY || assignment?.generalTest) {
    return ASSESSMENT_KIND.GENERAL_TEST;
  }
  return assignment?.practiceConfig?.sessionType === "assessment"
    ? ASSESSMENT_KIND.STANDARDS_TEST
    : ASSESSMENT_KIND.STANDARDS_PRACTICE;
};

export default deriveAssessmentKind;