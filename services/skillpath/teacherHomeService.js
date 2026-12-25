// The SkillPath home of a teacher: one table of standards, and the questions
// behind each one.
import mongoose from 'mongoose';
import GameAttempt from '../../models/GameAttempt.js';
import GameClassSetting from '../../models/GameClassSetting.js';
import GamePack from '../../models/GamePack.js';
import SkillpathDraft from '../../models/SkillpathDraft.js';
import { activeStudentsOf, fail, requireTeaching } from './access.js';
import { checkRows, publishedKeysFor } from './draftService.js';
import { buildQuestion, fieldsFromItem } from './questionFields.js';
import { ENOUGH_QUESTIONS, percentRight } from './rules.js';
import { leaderboardIsOn, loadSchoolRules } from './schoolRules.js';
import { listStandards } from './standardMatcher.js';
import { thisWeek } from './schoolWeek.js';

const oid = (value) => new mongoose.Types.ObjectId(String(value));
const publishQuery = ({ schoolId, classId, subjectId }) => ({
    school: schoolId, origin: 'publish', status: 'published', classIds: classId, subject: subjectId
});

/** First tries on each standard for these students, from one day to another. */
export const practiceByStandard = async ({ schoolId, studentIds, standardIds, from = null, to = null }) => {
    if (studentIds.length === 0 || standardIds.length === 0) return new Map();
    const answeredAt = { ...(from ? { $gte: from } : {}), ...(to ? { $lt: to } : {}) };
    const rows = await GameAttempt.aggregate([
        {
            $match: {
                school: oid(schoolId),
                standardId: { $in: standardIds.map(oid) },
                student: { $in: studentIds.map(oid) },
                ...(Object.keys(answeredAt).length > 0 ? { answeredAt } : {})
            }
        },
        {
            $group: {
                _id: '$standardId',
                students: { $addToSet: '$student' },
                answered: { $sum: 1 },
                right: { $sum: { $cond: ['$correct', 1, 0] } }
            }
        }
    ]);
    return new Map(rows.map((row) => [String(row._id), { students: row.students.length, answered: row.answered, right: row.right }]));
};

export const teacherHome = async (req, { classId, subjectId }) => {
    const { classDoc, subject } = await requireTeaching(req, classId, subjectId);
    const scope = { schoolId: req.schoolId, classId, subjectId };
    const [standards, packs, students, week, drafts, publishedKeys, rules, classSetting] = await Promise.all([
        listStandards({ schoolId: req.schoolId, subjectId, grade: classDoc.grade }),
        GamePack.find(publishQuery(scope)).select('publishedRevision.items.standardId').lean(),
        activeStudentsOf(classId, req.schoolId),
        thisWeek(),
        SkillpathDraft.find({ school: req.schoolId, class: classId, subject: subjectId }).sort({ updatedAt: -1 }).limit(60).lean(),
        publishedKeysFor(scope),
        loadSchoolRules(req.schoolId),
        GameClassSetting.findOne({ school: req.schoolId, class: classId }).lean()
    ]);
    const questionCount = new Map();
    packs.forEach((pack) => (pack.publishedRevision?.items || []).forEach((item) => {
        const key = String(item.standardId || '');
        questionCount.set(key, (questionCount.get(key) || 0) + 1);
    }));
    const practice = await practiceByStandard({
        schoolId: req.schoolId,
        studentIds: students.map((student) => student._id),
        standardIds: standards.map((standard) => standard._id),
        from: week.start,
        to: week.end
    });
    return {
        class: { _id: String(classDoc._id), name: classDoc.name, section: classDoc.section || '', grade: classDoc.grade },
        subject: { _id: String(subject._id), name: subject.name, nameAr: subject.nameAr || '' },
        studentCount: students.length,
        enoughQuestions: ENOUGH_QUESTIONS,
        leaderboard: leaderboardIsOn({ rules, classDoc, classSetting }),
        standards: standards.map((standard) => {
            const id = String(standard._id);
            const figures = practice.get(id) || { students: 0, answered: 0, right: 0 };
            return {
                _id: id,
                code: standard.code,
                name: standard.name,
                questions: questionCount.get(id) || 0,
                studentsPractised: figures.students,
                answered: figures.answered,
                rightFirstTime: percentRight(figures.right, figures.answered)
            };
        }),
        waiting: drafts.map((draft) => {
            const checked = checkRows(draft.rows, { standards, publishedKeys });
            const problems = checked.filter((entry) => entry.problems.length > 0).length;
            return {
                _id: String(draft._id),
                title: draft.title,
                fromFinishedWork: Boolean(draft.sourceKey),
                problems,
                ready: checked.length - problems,
                updatedAt: draft.updatedAt
            };
        }).filter((draft) => draft.problems + draft.ready > 0)
    };
};

/** The questions students practise for one standard. */
export const listPublishedQuestions = async (req, { classId, subjectId, standardId }) => {
    await requireTeaching(req, classId, subjectId);
    if (!mongoose.isValidObjectId(standardId)) fail(400, 'STANDARD_NOT_FOUND', 'Choose a standard from the list.');
    const packs = await GamePack.find(publishQuery({ schoolId: req.schoolId, classId, subjectId })).sort({ createdAt: -1 }).lean();
    return packs.flatMap((pack) => (pack.publishedRevision?.items || [])
        .filter((item) => String(item.standardId || '') === String(standardId))
        .map((item) => ({
            packId: String(pack._id),
            itemId: item.externalId,
            standardId: String(item.standardId),
            ...fieldsFromItem(item)
        })));
};

const loadPublishedPack = async (req, packId, itemId) => {
    if (!mongoose.isValidObjectId(packId)) fail(404, 'QUESTION_NOT_FOUND', 'This question was not found.');
    const pack = await GamePack.findOne({ _id: packId, school: req.schoolId, origin: 'publish' }).lean();
    const items = pack?.publishedRevision?.items || [];
    const index = items.findIndex((item) => item.externalId === itemId);
    if (index === -1) fail(404, 'QUESTION_NOT_FOUND', 'This question was not found.');
    const { classDoc } = await requireTeaching(req, pack.classIds[0], pack.subject);
    return { pack, items, index, classDoc };
};

// Students in the middle of a practice keep the question they were given; the
// change shows from their next practice on.
const saveItems = async (req, pack, items) => {
    const version = pack.publishedRevision.version;
    const saved = await GamePack.findOneAndUpdate(
        { _id: pack._id, school: req.schoolId, 'publishedRevision.version': version },
        {
            $set: {
                items,
                'publishedRevision.items': items,
                'publishedRevision.version': version + 1,
                ...(items.length === 0 ? { status: 'archived' } : {})
            }
        },
        { new: true }
    ).lean();
    if (!saved) fail(409, 'QUESTION_CHANGED', 'This question was just changed. Reload the page.');
};

export const removePublishedQuestion = async (req, packId, itemId) => {
    const { pack, items, index } = await loadPublishedPack(req, packId, itemId);
    await saveItems(req, pack, items.filter((_, position) => position !== index));
    return { removed: true };
};

export const editPublishedQuestion = async (req, packId, itemId, { fields = {}, standardId } = {}) => {
    const { pack, items, index, classDoc } = await loadPublishedPack(req, packId, itemId);
    const current = items[index];
    const standards = await listStandards({ schoolId: req.schoolId, subjectId: pack.subject, grade: classDoc.grade });
    const standard = standards.find((entry) => String(entry._id) === String(standardId || current.standardId));
    if (!standard) fail(400, 'STANDARD_NOT_FOUND', 'Choose a standard from the list.');
    const next = { ...fieldsFromItem(current), ...fields };
    const { item, problems } = buildQuestion(next, { externalId: itemId, standardCode: standard.code });
    if (!item) return { problems };
    const changed = items.map((entry, position) => (
        position === index ? { ...item, standardId: standard._id, sourceRef: current.sourceRef } : entry
    ));
    await saveItems(req, pack, changed);
    return { question: { packId, itemId, standardId: String(standard._id), ...fieldsFromItem(item) }, problems: [] };
};
