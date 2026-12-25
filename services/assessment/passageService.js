import crypto from 'node:crypto';
import AssessmentPassage from '../../models/AssessmentPassage.js';

export const normalizePassageText = (value) => String(value ?? '')
  .replace(/\r\n/g, '\n')
  .replace(/[ \t]+/g, ' ')
  .replace(/ ?\n ?/g, '\n')
  .replace(/\n{3,}/g, '\n\n')
  .trim();

export const buildPassageHash = (value) => crypto
  .createHash('sha256')
  .update(normalizePassageText(value))
  .digest('hex');

const contextFilter = ({ contextType, plan = null, assignment = null }) => ({
  contextType,
  plan: plan || null,
  assignment: assignment || null
});

/**
 * Store one passage per context key. Identical re-imports are silent; the same key with
 * different text is reported so the import can reject the row instead of guessing.
 */
export const resolveAssessmentPassage = async ({
  schoolId,
  contextType,
  plan = null,
  assignment = null,
  passageKey,
  title = '',
  text,
  source = '',
  language = '',
  accessibilityText = '',
  createdBy = null,
  write = true
}) => {
  const key = String(passageKey ?? '').trim();
  const body = String(text ?? '').trim();
  if (!key || !body) return { passage: null, conflict: null, error: null };

  const contentHash = buildPassageHash(body);
  const base = contextFilter({ contextType, plan, assignment });
  const existing = await AssessmentPassage.findOne({ ...base, school: schoolId, passageKey: key }).lean();

  if (existing && existing.contentHash && existing.contentHash !== contentHash) {
    return {
      passage: existing,
      conflict: {
        passageKey: key,
        problem: `Passage "${key}" already exists in this context with different text.`,
        fix: 'Use one passage id for one text. Give the new text its own passage id, or keep the original wording.'
      },
      error: null
    };
  }

  if (existing) {
    if (!write) return { passage: existing, conflict: null, error: null };
    const nextTitle = String(title ?? '').trim() || existing.title;
    if (nextTitle === existing.title && String(source ?? '').trim() === existing.source) {
      return { passage: existing, conflict: null, error: null };
    }
    return {
      passage: await AssessmentPassage.findByIdAndUpdate(
        existing._id,
        { $set: { title: nextTitle, source: String(source ?? '').trim() || existing.source } },
        { new: true, lean: true }
      ),
      conflict: null,
      error: null
    };
  }

  if (!write) return { passage: null, conflict: null, error: null };

  try {
    const created = await AssessmentPassage.create({
      school: schoolId,
      contextType,
      plan: plan || null,
      assignment: assignment || null,
      passageKey: key,
      title: String(title ?? '').trim(),
      text: body,
      source: String(source ?? '').trim(),
      language: String(language ?? '').trim(),
      accessibilityText: String(accessibilityText ?? '').trim(),
      contentHash,
      createdBy
    });
    return { passage: created.toObject ? created.toObject({ virtuals: false }) : created, conflict: null, error: null };
  } catch (error) {
    if (String(error?.code) === 11000) {
      const raced = await AssessmentPassage.findOne({ ...base, school: schoolId, passageKey: key }).lean();
      const racedConflict = raced && raced.contentHash && raced.contentHash !== contentHash
        ? { passageKey: key, problem: `Passage "${key}" already exists in this context with different text.`, fix: 'Give the new text its own passage id.' }
        : null;
      return { passage: raced || null, conflict: racedConflict, error: null };
    }
    return { passage: null, conflict: null, error: error.message };
  }
};

/**
 * Read one stored passage by its authored key, without creating anything.
 */
export const findAssessmentPassage = async ({
  schoolId,
  contextType,
  plan = null,
  assignment = null,
  passageKey
}) => {
  const key = String(passageKey ?? '').trim();
  if (!key) return null;
  return AssessmentPassage.findOne({ ...contextFilter({ contextType, plan, assignment }), school: schoolId, passageKey: key }).lean();
};

/**
 * Older questions, and rows that only repeat a passage_id, hold a link to their text and not the
 * text itself. This fills it in from the same set of questions or from the stored passages.
 */
export const fillMissingPassages = async ({ schoolId, assignmentId, questions = [] }) => {
  const word = (value) => String(value ?? '').trim();
  const lacksText = (question) => !word(question?.passageText) && Boolean(word(question?.passageId) || question?.passage);
  if (!questions.some(lacksText)) return questions;

  const byKey = new Map();
  questions.forEach((question) => {
    const key = word(question?.passageId);
    if (key && word(question.passageText) && !byKey.has(key)) {
      byKey.set(key, { title: question.passageTitle, text: question.passageText });
    }
  });
  const waiting = questions.filter((question) => lacksText(question) && !byKey.has(word(question.passageId)));
  const ids = waiting.map((question) => question.passage).filter(Boolean);
  const keys = waiting.map((question) => word(question.passageId)).filter(Boolean);
  const byId = new Map();
  if (waiting.length) {
    const stored = await AssessmentPassage.find({
      school: schoolId,
      $or: [
        { _id: { $in: ids } },
        { contextType: 'standards', assignment: assignmentId, passageKey: { $in: keys } }
      ]
    }).lean();
    stored.forEach((passage) => {
      byId.set(String(passage._id), passage);
      if (String(passage.assignment || '') === String(assignmentId) && !byKey.has(passage.passageKey)) byKey.set(passage.passageKey, passage);
    });
  }
  return questions.map((question) => {
    if (!lacksText(question)) return question;
    const passage = byId.get(String(question.passage || '')) || byKey.get(word(question.passageId));
    if (!passage) return question;
    return {
      ...question,
      passageTitle: word(question.passageTitle) || word(passage.title),
      passageText: passage.text,
      ...(passage.source ? { passageSource: passage.source } : {}),
      ...(passage.language ? { passageLanguage: passage.language } : {})
    };
  });
};

export const buildPassageSnapshot = (passage) => {
  if (!passage) return null;
  const text = normalizePassageText(passage.text);
  if (!text) return null;
  return {
    passageId: passage._id ? String(passage._id) : '',
    passageKey: String(passage.passageKey || ''),
    title: String(passage.title || ''),
    text,
    source: String(passage.source || ''),
    language: String(passage.language || ''),
    accessibilityText: String(passage.accessibilityText || ''),
    contentHash: passage.contentHash || buildPassageHash(text)
  };
};
