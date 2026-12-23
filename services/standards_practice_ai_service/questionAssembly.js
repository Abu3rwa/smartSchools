import {
  QUESTION_TYPES,
  MC_LABELS,
  AMBIGUOUS_MC_OPTION_PATTERN,
  LEGACY_MC_OPTION_SUFFIX_PATTERN,
  CONFUSING_TF_PATTERN,
  QUESTION_STOP_WORDS,
  practiceQuestionSchema,
} from "./constants.js";

export default {
  _normalizeAndValidateQuestion({
    raw,
    requestedQuestionType,
    requestedDifficulty,
    gradeLevel,
    studentFirstName,
    questionMemory,
    standardCode = "",
    attemptSeed = "",
    trueFalseTargetAnswer = null,
    preserveFullText = false,
  }) {
    const parsedResult = practiceQuestionSchema.safeParse(raw);
    if (!parsedResult.success) {
      const issues = parsedResult.error?.issues ?? [];
      const message = issues
        .map((issue) => issue?.message || "invalid field")
        .join("; ");
      throw new Error(`Invalid question schema: ${message || "schema mismatch"}`);
    }

    const parsed = parsedResult.data;
    const resolvedType =
      QUESTION_TYPES.includes(requestedQuestionType)
        ? requestedQuestionType
        : QUESTION_TYPES.includes(parsed.questionType)
          ? parsed.questionType
          : requestedQuestionType || "multiple_choice";
    if (!QUESTION_TYPES.includes(resolvedType)) {
      throw new Error(`Unsupported questionType: ${resolvedType}`);
    }

    const limits = this._getTextLimitsByGrade(gradeLevel);
    const maxInstructionLength = preserveFullText
      ? Number.POSITIVE_INFINITY
      : limits.questionMax;
    const maxQuestionTextLength = preserveFullText
      ? Number.POSITIVE_INFINITY
      : limits.questionTextMax;
    const maxExplanationLength = preserveFullText
      ? Number.POSITIVE_INFINITY
      : limits.explanationMax;
    const optionMaxLength = preserveFullText
      ? Number.POSITIVE_INFINITY
      : limits.optionMax;
    const shortAnswerCorrectMaxLength = preserveFullText
      ? Number.POSITIVE_INFINITY
      : Math.max(80, Math.floor(limits.explanationMax * 0.8));
    const initialCorrectAnswerMaxLength =
      resolvedType === "short_answer" ? shortAnswerCorrectMaxLength : 20;

    const instruction = this._sanitizeText(parsed.instruction || "", {
      maxLength: maxInstructionLength,
      sentenceCase: true,
    });

    let questionText = this._sanitizeText(parsed.questionText, {
      maxLength: maxQuestionTextLength,
      sentenceCase: true,
      preserveLineBreaks: true,
    });
    questionText = this._ensureStudentNameInStem(questionText, studentFirstName, {
      preserveFullText,
    });

    const explanation = this._sanitizeText(parsed.explanation || "", {
      maxLength: maxExplanationLength,
      sentenceCase: true,
    });

    let normalizedOptions = [];
    let normalizedCorrectAnswer = this._sanitizeText(parsed.correctAnswer, {
      maxLength: initialCorrectAnswerMaxLength,
      sentenceCase: false,
    });

    if (resolvedType === "multiple_choice") {
      const normalized = this._normalizeMultipleChoicePayload({
        options: parsed.options,
        correctAnswer: normalizedCorrectAnswer,
        optionMaxLength,
        seed: `${attemptSeed}|${standardCode}|${questionText}`,
      });
      normalizedOptions = normalized.options;
      normalizedCorrectAnswer = normalized.correctAnswer;
    } else if (resolvedType === "true_false") {
      normalizedOptions =
        this._shuffleTrueFalseOptionsDeterministic(attemptSeed);
      const resolvedAnswer = this._resolveTrueFalseAnswer({
        rawAnswer: normalizedCorrectAnswer,
        rawOptions: parsed.options,
      });
      if (!resolvedAnswer) {
        throw new Error(
          "true_false correctAnswer must resolve to True or False",
        );
      }
      if (trueFalseTargetAnswer && resolvedAnswer !== trueFalseTargetAnswer) {
        throw new Error(
          `true_false correctAnswer must match target ${trueFalseTargetAnswer}`,
        );
      }
      normalizedCorrectAnswer = resolvedAnswer;
    } else {
      normalizedOptions = [];
      normalizedCorrectAnswer = this._sanitizeText(normalizedCorrectAnswer, {
        maxLength: shortAnswerCorrectMaxLength,
        sentenceCase: true,
      });
    }

    if (this._isDuplicateQuestion(questionText, questionMemory)) {
      throw new Error(
        "Question is a duplicate or near-duplicate of recent session content",
      );
    }

    return {
      instruction,
      questionText,
      questionType: resolvedType,
      options: normalizedOptions,
      correctAnswer: normalizedCorrectAnswer,
      explanation,
      difficulty: this._sanitizeDifficulty(parsed.difficulty || requestedDifficulty),
      skill: this._sanitizeText(parsed.skill || "", { maxLength: 60, sentenceCase: false }),
      subskill: this._sanitizeText(parsed.subskill || "", { maxLength: 60, sentenceCase: false }),
      gradingMode: parsed.gradingMode || "conceptual",
      acceptableAnswers: Array.isArray(parsed.acceptableAnswers) ? parsed.acceptableAnswers.filter(Boolean) : [],
      evaluationCriteria: this._sanitizeText(parsed.evaluationCriteria || "", { maxLength: 300, sentenceCase: false }),
    };
  },

  /**
   * Cleans and shuffles the choices of one question. A question being written
   * must bring four real, different choices, otherwise it is written again. A
   * stored question keeps the choices its author gave it: none is ever made up.
   */
  _normalizeMultipleChoicePayload({
    options = [],
    correctAnswer,
    optionMaxLength,
    seed,
    asAuthored = false,
  }) {
    const cleanOption = (value) => {
      const text = this._stripLegacyMcOptionSuffix(value || "").trim();
      return asAuthored
        ? text
        : this._sanitizeText(text, { maxLength: optionMaxLength, sentenceCase: true });
    };
    // Choices may differ only in a capital letter, which can be the whole point.
    const keyOf = (text) =>
      asAuthored ? text : this._normalizeMcOptionForComparison(text);
    const rawOptions = (Array.isArray(options) ? options : []).slice(0, 4);
    const answerLabel = String(correctAnswer || "").trim().toUpperCase();
    const labelled = rawOptions.find(
      (option, index) =>
        String(option?.label || MC_LABELS[index]).trim().toUpperCase() ===
        answerLabel,
    );
    const correctKey = keyOf(cleanOption(labelled?.text || correctAnswer));

    const seen = new Set();
    const distinct = [];
    for (const option of rawOptions) {
      const text = cleanOption(option?.text);
      const key = keyOf(text);
      if (!text || !key || seen.has(key)) continue;
      seen.add(key);
      distinct.push({ key, text });
    }
    const refersToOthers = distinct.some(({ text }) =>
      AMBIGUOUS_MC_OPTION_PATTERN.test(text),
    );
    if (!asAuthored && (distinct.length < 4 || refersToOthers)) {
      throw new Error(
        "multiple_choice needs four different options, without all or none of the above",
      );
    }

    const correctIndex = distinct.findIndex(({ key }) => key === correctKey);
    if (correctIndex < 0) {
      throw new Error("multiple_choice correctAnswer must match one option");
    }
    const cleaned = distinct.map(({ text }, index) => ({
      label: MC_LABELS[index],
      text,
    }));
    // "Both A and B" is only right while the choices stay where they are.
    if (refersToOthers) {
      return { options: cleaned, correctAnswer: MC_LABELS[correctIndex] };
    }

    const shuffled = this._shuffleOptionsDeterministic(cleaned, correctIndex, seed);
    return {
      options: shuffled.options,
      correctAnswer: MC_LABELS[shuffled.correctIndex],
    };
  },

  _sanitizeTrueFalseStatement(value, maxLength = 320) {
    const cleaned = this._sanitizeText(value || "", {
      maxLength,
      sentenceCase: true,
    }).replace(/^\s*true\s*or\s*false\s*:\s*/i, "");
    return cleaned.trim();
  },

  _isConfusingTrueFalseStatement(text) {
    const clean = this._sanitizeText(text || "", {
      maxLength: 600,
      sentenceCase: false,
    });
    if (!clean) return true;
    if (CONFUSING_TF_PATTERN.test(clean)) return true;
    const wordCount = clean.split(/\s+/).filter(Boolean).length;
    if (wordCount > 32) return true;
    return false;
  },

  _inferTrueFalseHeuristic(statement) {
    const normalized = this._normalizeForComparison(statement || "").replace(
      /\s+/g,
      "",
    );
    if (!normalized) return null;

    if (
      normalized.includes("multiply") &&
      normalized.includes("10") &&
      normalized.includes("exactly") &&
      normalized.includes("zero") &&
      normalized.includes("regardlessofwhether")
    ) {
      return "False";
    }

    return null;
  },

  _shuffleOptionsDeterministic(options, correctIndex, seed) {
    const rng = this._createSeededRng(seed);
    const pool = options.map((option, index) => ({
      text: option.text,
      originalIndex: index,
    }));

    for (let i = pool.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rng() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }

    let newCorrectIndex = 0;
    const shuffledOptions = pool.map((option, index) => {
      if (option.originalIndex === correctIndex) {
        newCorrectIndex = index;
      }
      return {
        label: MC_LABELS[index],
        text: option.text,
      };
    });

    return { options: shuffledOptions, correctIndex: newCorrectIndex };
  },

  _shuffleTrueFalseOptionsDeterministic(seed) {
    const options = [
      { label: "True", text: "True" },
      { label: "False", text: "False" },
    ];
    const rng = this._createSeededRng(`tf|${seed || "default"}`);
    return rng() >= 0.5 ? [options[1], options[0]] : options;
  },

  _buildQuestionMemory({
    previousQuestions = [],
    previousQuestionFingerprints = [],
    recentAttempts = [],
  }) {
    const memoryEntries = [];
    const fingerprints = new Set();

    const pushQuestion = (text) => {
      const cleaned = this._sanitizeText(text || "", {
        maxLength: 450,
        sentenceCase: false,
      });
      if (!cleaned) return;
      const fingerprint = this._buildQuestionFingerprint(cleaned);
      if (!fingerprint || fingerprints.has(fingerprint)) return;
      fingerprints.add(fingerprint);
      memoryEntries.push({
        text: cleaned,
        fingerprint,
        tokenSet: this._buildSemanticTokenSet(cleaned),
      });
    };

    previousQuestions.forEach(pushQuestion);
    recentAttempts.forEach((attempt) => pushQuestion(attempt?.questionText));
    previousQuestionFingerprints.forEach((fingerprint) => {
      const normalized = this._normalizeForComparison(fingerprint || "");
      if (normalized) fingerprints.add(normalized);
    });

    return {
      entries: memoryEntries.slice(0, 40),
      fingerprintSet: fingerprints,
      recentQuestions: memoryEntries.map((entry) => entry.text).slice(0, 20),
    };
  },

  _isDuplicateQuestion(questionText, questionMemory) {
    const fingerprint = this._buildQuestionFingerprint(questionText);
    if (!fingerprint) return false;
    if (questionMemory.fingerprintSet.has(fingerprint)) return true;

    const candidateTokenSet = this._buildSemanticTokenSet(questionText);
    for (const existing of questionMemory.entries) {
      if (
        this._isNearDuplicateQuestion(
          candidateTokenSet,
          questionText,
          existing,
        )
      ) {
        return true;
      }
    }
    return false;
  },

  _isNearDuplicateQuestion(candidateTokenSet, candidateText, existingEntry) {
    const similarity = this._jaccardSimilarity(
      candidateTokenSet,
      existingEntry.tokenSet,
    );
    if (similarity >= 0.78) return true;

    const normalizedCandidate = this._normalizeForComparison(candidateText);
    const normalizedExisting = existingEntry.fingerprint;
    if (!normalizedCandidate || !normalizedExisting) return false;
    if (normalizedCandidate === normalizedExisting) return true;

    return (
      normalizedCandidate.length >= 40 &&
      normalizedExisting.length >= 40 &&
      (normalizedCandidate.includes(normalizedExisting) ||
        normalizedExisting.includes(normalizedCandidate))
    );
  },

  _buildSemanticTokenSet(text) {
    const normalized = this._normalizeForComparison(text);
    if (!normalized) return new Set();
    return new Set(
      normalized
        .split(" ")
        .map((token) => token.trim())
        .filter((token) => token && !QUESTION_STOP_WORDS.has(token)),
    );
  },

  _buildQuestionFingerprint(text) {
    const normalized = this._normalizeForComparison(text);
    if (!normalized) return "";
    return normalized
      .split(" ")
      .filter((token) => token && !QUESTION_STOP_WORDS.has(token))
      .slice(0, 40)
      .join(" ");
  },

  _stripLegacyMcOptionSuffix(text) {
    return String(text || "").replace(LEGACY_MC_OPTION_SUFFIX_PATTERN, "").trim();
  },

  _normalizeMcOptionForComparison(text) {
    return this._stripLegacyMcOptionSuffix(text)
      .toLowerCase()
      .replace(/\s+/g, " ")
      .trim();
  },

  _resolveChoiceAnswerLabel(answer, questionOptions = []) {
    const normalized = String(answer || "").trim().toUpperCase();
    if (!normalized) return "";
    if (MC_LABELS.includes(normalized)) return normalized;

    const leadingLabel = normalized.match(/^([A-D])[).:\-\s]/);
    if (leadingLabel?.[1]) return leadingLabel[1];

    const anyLabel = normalized.match(/\b([A-D])\b/);
    if (anyLabel?.[1] && normalized.length <= 16) return anyLabel[1];

    const optionMatch =
      Array.isArray(questionOptions) &&
      questionOptions.find(
        (option) =>
          this._normalizeForComparison(option?.text || "") ===
          this._normalizeForComparison(answer),
      );
    if (optionMatch?.label) {
      const label = String(optionMatch.label).trim().toUpperCase();
      if (MC_LABELS.includes(label)) return label;
    }

    return normalized;
  },

  _normalizeTrueFalseToken(value) {
    const normalized = this._normalizeForComparison(value || "").replace(
      /\s+/g,
      "",
    );
    if (!normalized) return null;
    if (
      normalized === "true" ||
      normalized === "t" ||
      normalized === "yes" ||
      normalized === "y" ||
      normalized === "1"
    ) {
      return "True";
    }
    if (
      normalized === "false" ||
      normalized === "f" ||
      normalized === "no" ||
      normalized === "n" ||
      normalized === "0"
    ) {
      return "False";
    }
    if (normalized.includes("true") && !normalized.includes("false")) {
      return "True";
    }
    if (normalized.includes("false") && !normalized.includes("true")) {
      return "False";
    }
    return null;
  },

  _resolveTrueFalseAnswer({ rawAnswer, rawOptions = [] } = {}) {
    const direct = this._normalizeTrueFalseToken(rawAnswer);
    if (direct) return direct;

    const normalizedAnswer = String(rawAnswer || "").trim().toUpperCase();
    if (!normalizedAnswer || !Array.isArray(rawOptions)) return null;

    const matchedByLabel = rawOptions.find(
      (option) => String(option?.label || "").trim().toUpperCase() === normalizedAnswer,
    );
    if (matchedByLabel) {
      return this._normalizeTrueFalseToken(
        matchedByLabel.text || matchedByLabel.label,
      );
    }

    const matchedByText = rawOptions.find(
      (option) =>
        this._normalizeForComparison(option?.text || "") ===
        this._normalizeForComparison(rawAnswer),
    );
    if (matchedByText) {
      return this._normalizeTrueFalseToken(
        matchedByText.text || matchedByText.label,
      );
    }

    return null;
  },

  _ensureStudentNameInStem(
    questionText,
    studentFirstName,
    { preserveFullText = false } = {},
  ) {
    const baseText = this._sanitizeText(questionText || "", {
      maxLength: preserveFullText ? Number.POSITIVE_INFINITY : 420,
      sentenceCase: true,
      preserveLineBreaks: true,
    });
    const firstName = this._normalizeStudentName(studentFirstName);
    if (!firstName || firstName === "Student") {
      return baseText.replace(/^student\s*,\s*/i, "");
    }

    const leadingNamePattern = new RegExp(
      `^${this._escapeRegex(firstName)}\\s*,\\s*`,
      "i",
    );
    return baseText.replace(leadingNamePattern, "");
  },
};
