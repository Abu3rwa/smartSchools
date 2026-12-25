// The check page: from a dropped file (or a finished piece of work) to
// published questions. Nothing is lost on the way, and nothing is added twice.
import { createHash } from 'node:crypto';
import mongoose from 'mongoose';
import GamePack from '../../models/GamePack.js';
import SkillpathDraft from '../../models/SkillpathDraft.js';
import { withTransaction } from '../../utils/withTransaction.js';
import { fail, requireTeaching } from './access.js';
import { parseQuestionCsv } from './questionCsv.js';
import { buildQuestion, questionKeyOf } from './questionFields.js';
import { createStandardMatcher, listStandards } from './standardMatcher.js';

const EDITABLE = ['type', 'prompt', 'answer', 'passage', 'hint', 'explanation'];
const FIELD_MAX = 8000;

const text = (value) => String(value ?? '').trim().slice(0, FIELD_MAX);
const rowIdFor = (index) => `q${index + 1}`;

/** Questions this class can already practise for this subject. */
export const publishedKeysFor = async ({ schoolId, classId, subjectId }) => {
    const packs = await GamePack.find({ school: schoolId, origin: 'publish', status: 'published', classIds: classId, subject: subjectId })
        .select('publishedRevision.items')
        .lean();
    return new Set(packs.flatMap((pack) => (pack.publishedRevision?.items || []).map(questionKeyOf)));
};

/** Every open question with what is still wrong with it, worked out afresh. */
export const checkRows = (rows, { standards, publishedKeys }) => {
    const standardById = new Map(standards.map((standard) => [String(standard._id), standard]));
    const seen = new Set();
    return rows.filter((row) => row.state === 'open').map((row) => {
        const standard = standardById.get(String(row.standardId || '')) || null;
        const { item, type, problems } = buildQuestion(row, { externalId: row.rowId, standardCode: standard?.code });
        const found = [...problems];
        if (!standard) found.push({ kind: 'standard', code: 'no_standard' });
        let key = '';
        if (item) {
            key = questionKeyOf(item);
            const repeated = publishedKeys.has(key) || seen.has(key);
            seen.add(key);
            if (repeated && !row.keepDuplicate) found.push({ kind: 'duplicate', code: 'already_have' });
        }
        return { row, item, type, key, standard, problems: found };
    });
};

const rowView = ({ row, type, standard, problems }, standardById) => ({
    rowId: row.rowId,
    line: row.line,
    type,
    prompt: row.prompt,
    options: row.options,
    answer: row.answer,
    passage: row.passage,
    hint: row.hint,
    explanation: row.explanation,
    standardText: row.standardText,
    standardId: standard ? String(standard._id) : null,
    suggestedStandardId: standardById.has(String(row.suggestedStandardId || '')) ? String(row.suggestedStandardId) : null,
    problems
});

const loadCheck = async (draft) => {
    const [standards, publishedKeys] = await Promise.all([
        listStandards({ schoolId: draft.school, subjectId: draft.subject, grade: draft.grade }),
        publishedKeysFor({ schoolId: draft.school, classId: draft.class, subjectId: draft.subject })
    ]);
    return { standards, checked: checkRows(draft.rows, { standards, publishedKeys }) };
};

export const draftView = async (draft, { classDoc, subject }) => {
    const { standards, checked } = await loadCheck(draft);
    const standardById = new Map(standards.map((standard) => [String(standard._id), standard]));
    const views = checked.map((entry) => rowView(entry, standardById));
    return {
        _id: String(draft._id),
        title: draft.title,
        classId: String(draft.class),
        className: classDoc.name,
        section: classDoc.section || '',
        subjectId: String(draft.subject),
        subjectName: subject.name,
        subjectNameAr: subject.nameAr || '',
        grade: draft.grade,
        leftOut: draft.leftOut || 0,
        fromFinishedWork: Boolean(draft.sourceKey),
        revision: draft.revision,
        publishCount: draft.publishCount,
        publishedTotal: draft.rows.filter((row) => row.state === 'published').length,
        problems: views.filter((row) => row.problems.length > 0),
        ready: views.filter((row) => row.problems.length === 0),
        standards: standards.map(({ _id, code, name }) => ({ _id: String(_id), code, name }))
    };
};

export const loadDraft = async (req, draftId) => {
    if (!mongoose.isValidObjectId(draftId)) fail(404, 'DRAFT_NOT_FOUND', 'These questions were not found.');
    const draft = await SkillpathDraft.findOne({ _id: draftId, school: req.schoolId }).lean();
    if (!draft) fail(404, 'DRAFT_NOT_FOUND', 'These questions were not found.');
    const teaching = await requireTeaching(req, draft.class, draft.subject);
    return { draft, ...teaching };
};

const rowsWithStandards = (questions, standards) => {
    const matcher = createStandardMatcher(standards);
    const known = new Set(standards.map((standard) => String(standard._id)));
    return questions.map((question, index) => {
        const given = question.standardId && known.has(String(question.standardId)) ? question.standardId : null;
        const standard = given || matcher.find(question.standardText)?._id || null;
        return {
            rowId: rowIdFor(index),
            line: question.line ?? null,
            state: 'open',
            type: text(question.type),
            prompt: text(question.prompt),
            options: (question.options || []).map(text).filter(Boolean).slice(0, 10),
            answer: text(question.answer),
            passage: text(question.passage),
            hint: text(question.hint),
            explanation: text(question.explanation),
            standardText: text(question.standardText).slice(0, 200),
            standardId: standard,
            suggestedStandardId: standard ? null : matcher.suggest(question)?._id || null,
            sourceRef: question.sourceRef
        };
    });
};

const saveNewDraft = async (payload, findExisting) => {
    try {
        return (await SkillpathDraft.create(payload)).toObject();
    } catch (error) {
        // The same file or the same work arrived twice at the same moment.
        if (error?.code === 11000) {
            const existing = await findExisting();
            if (existing) return existing;
        }
        throw error;
    }
};

export const createDraftFromCsv = async (req, { classId, subjectId, content, fileName }) => {
    const teaching = await requireTeaching(req, classId, subjectId);
    const questions = parseQuestionCsv(content);
    const standards = await listStandards({ schoolId: req.schoolId, subjectId, grade: teaching.classDoc.grade });
    if (standards.length === 0) fail(409, 'NO_STANDARDS', 'This subject has no standards for this grade yet.');
    const uploadKey = createHash('sha1').update(String(content)).digest('hex');
    const same = { school: req.schoolId, owner: req.user._id, class: classId, subject: subjectId, uploadKey };
    const existing = await SkillpathDraft.findOne(same).lean();
    // Dropping the same file again goes back to the same check page.
    if (existing) return { draft: existing, ...teaching, reopened: true };
    const draft = await saveNewDraft({
        ...same,
        grade: teaching.classDoc.grade,
        title: text(fileName).replace(/\.csv$/i, '').slice(0, 200),
        rows: rowsWithStandards(questions.map((question) => ({ ...question, sourceRef: { kind: 'csv' } })), standards)
    }, () => SkillpathDraft.findOne(same).lean());
    return { draft, ...teaching, reopened: false };
};

export const createDraftFromWork = async (req, { classId, subjectId, work }) => {
    const teaching = await requireTeaching(req, classId, subjectId);
    const sourceKey = `${work.kind}:${work.workId}`;
    const same = { school: req.schoolId, class: classId, sourceKey };
    const existing = await SkillpathDraft.findOne(same).lean();
    if (existing) return { draft: existing, ...teaching, reopened: true };
    const standards = await listStandards({ schoolId: req.schoolId, subjectId, grade: teaching.classDoc.grade });
    const draft = await saveNewDraft({
        ...same,
        owner: req.user._id,
        subject: subjectId,
        grade: teaching.classDoc.grade,
        title: text(work.title).slice(0, 200),
        leftOut: work.leftOut || 0,
        rows: rowsWithStandards(work.questions, standards)
    }, () => SkillpathDraft.findOne(same).lean());
    return { draft, ...teaching, reopened: false };
};

const updateRow = async (draft, rowId, change) => {
    const index = draft.rows.findIndex((row) => row.rowId === rowId);
    if (index === -1) fail(404, 'QUESTION_NOT_FOUND', 'This question was not found.');
    if (draft.rows[index].state !== 'open') fail(409, 'QUESTION_CLOSED', 'This question is already published or removed.');
    const saved = await SkillpathDraft.findOneAndUpdate(
        { _id: draft._id, school: draft.school, [`rows.${index}.rowId`]: rowId, [`rows.${index}.state`]: 'open' },
        {
            $set: Object.fromEntries(Object.entries(change).map(([field, value]) => [`rows.${index}.${field}`, value])),
            $inc: { revision: 1 }
        },
        { new: true }
    ).lean();
    if (!saved) fail(409, 'DRAFT_CHANGED', 'These questions changed. Reload the page.');
    return saved;
};

const standardOf = (standards, standardId) => {
    const standard = standards.find((entry) => String(entry._id) === String(standardId));
    if (!standard) fail(400, 'STANDARD_NOT_FOUND', 'Choose a standard from the list.');
    return standard;
};

/** One fix on the check page: edit, choose a standard, keep a repeat, or remove. */
export const changeRow = async (req, draftId, rowId, body = {}) => {
    const loaded = await loadDraft(req, draftId);
    const { draft } = loaded;
    if (body.action === 'remove') return { ...loaded, draft: await updateRow(draft, rowId, { state: 'removed' }) };
    if (body.action === 'keep') return { ...loaded, draft: await updateRow(draft, rowId, { keepDuplicate: true }) };
    const change = {};
    if (body.standardId) {
        const standards = await listStandards({ schoolId: draft.school, subjectId: draft.subject, grade: draft.grade });
        change.standardId = standardOf(standards, body.standardId)._id;
    }
    const fields = body.fields || {};
    EDITABLE.forEach((field) => { if (fields[field] !== undefined) change[field] = text(fields[field]); });
    if (Array.isArray(fields.options)) change.options = fields.options.map(text).filter(Boolean).slice(0, 10);
    if (Object.keys(change).length === 0) fail(400, 'NOTHING_TO_CHANGE', 'Nothing was changed.');
    return { ...loaded, draft: await updateRow(draft, rowId, change) };
};

/** Accepts the suggested standard on every question that only misses one. */
export const acceptSuggestions = async (req, draftId) => {
    const loaded = await loadDraft(req, draftId);
    const { draft } = loaded;
    const standards = await listStandards({ schoolId: draft.school, subjectId: draft.subject, grade: draft.grade });
    const known = new Set(standards.map((standard) => String(standard._id)));
    const change = {};
    draft.rows.forEach((row, index) => {
        if (row.state === 'open' && !known.has(String(row.standardId || '')) && known.has(String(row.suggestedStandardId || ''))) {
            change[`rows.${index}.standardId`] = row.suggestedStandardId;
        }
    });
    if (Object.keys(change).length === 0) return loaded;
    const saved = await SkillpathDraft.findOneAndUpdate(
        { _id: draft._id, school: draft.school, revision: draft.revision },
        { $set: change, $inc: { revision: 1 } },
        { new: true }
    ).lean();
    if (!saved) fail(409, 'DRAFT_CHANGED', 'These questions changed. Reload the page.');
    return { ...loaded, draft: saved };
};

export const discardDraft = async (req, draftId) => {
    const { draft } = await loadDraft(req, draftId);
    if (draft.publishCount === 0) {
        await SkillpathDraft.deleteOne({ _id: draft._id, school: draft.school, publishCount: 0 });
        return { removed: true };
    }
    // Published questions stay; only the ones still waiting are left out.
    const change = {};
    draft.rows.forEach((row, index) => { if (row.state === 'open') change[`rows.${index}.state`] = 'removed'; });
    if (Object.keys(change).length > 0) {
        const saved = await SkillpathDraft.findOneAndUpdate(
            { _id: draft._id, school: draft.school, revision: draft.revision },
            { $set: change, $inc: { revision: 1 } },
            { new: true }
        ).lean();
        if (!saved) fail(409, 'DRAFT_CHANGED', 'These questions changed. Reload the page.');
    }
    return { removed: true };
};

const publishedTitle = (subject, classDoc, now) => `${subject.name} · ${classDoc.name} · ${now.toISOString().slice(0, 10)}`.slice(0, 200);

/**
 * Sends the ready questions to the class. `expected` is how many times this
 * draft was already published when the teacher pressed the button: a second
 * press, or a retry after a lost connection, finds it higher and adds nothing.
 */
export const publishDraft = async (req, draftId, { expected } = {}) => {
    const loaded = await loadDraft(req, draftId);
    const already = (draft) => ({ ...loaded, draft, published: draft.lastPublishedCount || 0, already: true });
    if (Number.isInteger(expected) && loaded.draft.publishCount > expected) return already(loaded.draft);

    try {
        return await withTransaction(async (session) => {
            const draft = await SkillpathDraft.findOne({ _id: draftId, school: req.schoolId }).session(session).lean();
            if (draft.publishCount > loaded.draft.publishCount) return already(draft);
            const { checked } = await loadCheck(draft);
            const ready = checked.filter((entry) => entry.problems.length === 0);
            if (ready.length === 0) fail(409, 'NOTHING_READY', 'No question is ready yet.');

            const now = new Date();
            const number = draft.publishCount + 1;
            const items = ready.map(({ row, item, standard }) => ({
                ...item,
                standardId: standard._id,
                sourceRef: row.sourceRef || { kind: 'csv' }
            }));
            await GamePack.create([{
                school: draft.school,
                owner: req.user._id,
                key: `skillpath-${draft._id}-${number}`,
                title: publishedTitle(loaded.subject, loaded.classDoc, now),
                gradeLevels: [String(draft.grade)],
                subject: draft.subject,
                classIds: [draft.class],
                origin: 'publish',
                visibility: 'private',
                status: 'published',
                items,
                publishedRevision: { version: 1, publishedAt: now, publishedBy: req.user._id, items, skills: [] }
            }], { session });

            const published = new Set(ready.map(({ row }) => row.rowId));
            const change = { lastPublishedCount: ready.length };
            draft.rows.forEach((row, index) => { if (published.has(row.rowId)) change[`rows.${index}.state`] = 'published'; });
            const saved = await SkillpathDraft.findOneAndUpdate(
                { _id: draft._id, school: draft.school, revision: draft.revision, publishCount: draft.publishCount },
                { $set: change, $inc: { revision: 1, publishCount: 1 } },
                { new: true, session }
            ).lean();
            if (!saved) fail(409, 'DRAFT_CHANGED', 'These questions changed. Reload the page.');
            return { ...loaded, draft: saved, published: ready.length, already: false };
        });
    } catch (error) {
        if (error?.code !== 11000 && error?.code !== 'DRAFT_CHANGED') throw error;
        const draft = await SkillpathDraft.findOne({ _id: draftId, school: req.schoolId }).lean();
        if (draft && draft.publishCount > loaded.draft.publishCount) return already(draft);
        throw error;
    }
};
