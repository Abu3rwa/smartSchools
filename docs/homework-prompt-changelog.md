# Homework helper prompt changelog

Bump the matching entry in `services/homeworkPromptVersions.js` in the same change
as any prompt text or reply-shape change, and record it here.

| Version | Date | Change |
|---|---|---|
| `hw-guide-source-2026-11-28.1` | 2026-11-28 | S2: spoken guide turns grounded in an attached homework source instead of a lesson. |
| `hw-explain-voice-2026-11-28.1` | 2026-11-28 | S3: spoken straight-answer turns (worked solution, then one practice question and feedback). The straight-answer rules are now shared with the written helper through `tutorCore.js`. |
| `hw-guide-lesson-2026-11-28.1` | 2026-11-28 | S4: the written guide turn grounded in the text of a finished lesson instead of a photo. The lesson text comes only from `safeSlide` output, so it carries no answer key, teacher notes or level variants. |
| `hw-explain-lesson-2026-11-28.1` | 2026-11-28 | S4: the written straight-answer turn on a finished lesson. Same shape as `hw-explain-2026-11-27.1`; the material block and grounding line are the lesson-source ones. |
| `hw-guide-source-lesson-2026-11-28.1` | 2026-11-28 | S4: the spoken guide turn on a finished lesson. The source nouns and the "what the lesson is about" line differ from a homework photo. |
| `hw-explain-voice-lesson-2026-11-28.1` | 2026-11-28 | S4: the spoken straight-answer turn on a finished lesson. Same reply shape as `hw-explain-voice-2026-11-28.1`; grounding is the lesson-source one. |