/**
 * Identities of the homework-helper prompts and reply shapes.
 *
 * Bump a version in the same change as the prompt text or the shape it asks
 * for, and add the line to docs/homework-prompt-changelog.md. Every stored
 * session and message records the version that produced it.
 */

export const HOMEWORK_PROMPT_VERSIONS = {
  read: "hw-read-2026-11-27.1",
  guide: "hw-guide-2026-11-27.1",
  explain: "hw-explain-2026-11-27.1",
  // The spoken turn built on a source (S2). A source session speaks from the
  // homework text, not the lesson library, so it is versioned separately.
  source: "hw-guide-source-2026-11-28.1",
  // The spoken straight-answer turn on a source (S3).
  explainVoice: "hw-explain-voice-2026-11-28.1",
  // S4: a written turn grounded in a finished lesson instead of a photo.
  guideLesson: "hw-guide-lesson-2026-11-28.1",
  explainLesson: "hw-explain-lesson-2026-11-28.1",
  // S4: the spoken lesson review. Its grounding and its nouns differ from a
  // homework photo, so it carries its own identity.
  sourceLesson: "hw-guide-source-lesson-2026-11-28.1",
  explainVoiceLesson: "hw-explain-voice-lesson-2026-11-28.1",
};

export const HOMEWORK_EXPLAIN_CONSENT_VERSION = "hw-explain-consent-2026-11-27.1";