// The SkillPath home of a teacher: one table of standards, and the questions
// behind each one.
import mongoose from 'mongoose';
import GameAttempt from '../../models/GameAttempt.js';
import GameClassSetting from '../../models/GameClassSetting.js';
import Class from '../../models/Class.js';
import GamePack from '../../models/GamePack.js';
import SkillpathDraft from '../../models/SkillpathDraft.js';
import { activeStudentsOf, fail, listTeachingClasses, requireTeaching } from './access.js';
import { countByStandard, loadClassPacks, uniqueQuestions } from './classPacks.js';
import { checkRows } from './draftService.js';
import { buildQuestion, fieldsFromItem, questionKeyOf } from './questionFields.js';
import { ENOUGH_QUESTIONS, percentRight } from './rules.js';
import { leaderboardIsOn, loadSchoolRules } from './schoolRules.js';
import { listStandards } from './standardMatcher.js';
import { unitResultsService } from '../curriculumLoop/unitResultsService.js';
import { thisWeek } from './schoolWeek.js';

const oid = (value) => new mongoose.Types.ObjectId(String(value));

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
    const [standards, { packs }, students, week, drafts, rules, classSetting] = await Promise.all([
        listStandards({ schoolId: req.schoolId, subjectId, grade: classDoc.grade }),
        loadClassPacks({ schoolId: req.schoolId, classes: [classDoc], subjectId }),
        activeStudentsOf(classId, req.schoolId),
        thisWeek(),
        SkillpathDraft.find({ school: req.schoolId, class: classId, subject: subjectId }).sort({ updatedAt: -1 }).limit(60).lean(),
        loadSchoolRules(req.schoolId),
        GameClassSetting.findOne({ school: req.schoolId, class: classId }).lean()
    ]);
    // What students can practise: a question two sections share counts once.
    const questions = uniqueQuestions(packs);
    const questionCount = countByStandard(questions);
    const publishedKeys = new Set(questions.map((question) => question.key));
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
                problems,
                ready: checked.length - problems,
                updatedAt: draft.updatedAt
            };
        }).filter((draft) => draft.problems + draft.ready > 0)
    };
};

// Not yet or Almost, exactly as the class grid shows it.
const needsPractice = (cell) => {
    const score = cell.teachingStatus?.view || cell.teachingStatus?.rule;
    const status = score ? score.state === 'scored' && score.status : cell.level;
    return status === 'not_yet' || status === 'approaching';
};

/**
 * Standards students of this class need now, with no question to practise.
 * Read on its own, because class results take longer than the page.
 */
export const missingSkills = async (req, { classId, subjectId }, { results = unitResultsService } = {}) => {
    const { classDoc } = await requireTeaching(req, classId, subjectId);
    const [standards, { packs }, found, students] = await Promise.all([
        listStandards({ schoolId: req.schoolId, subjectId, grade: classDoc.grade }),
        loadClassPacks({ schoolId: req.schoolId, classes: [classDoc], subjectId }),
        results.getClassResults({ req, classId, subjectId, academicYear: classDoc.academicYear }),
        activeStudentsOf(classId, req.schoolId)
    ]);
    const have = countByStandard(uniqueQuestions(packs));
    const active = new Set(students.map((student) => String(student._id)));
    const need = new Map();
    found.cells.filter((cell) => active.has(String(cell.studentId)) && needsPractice(cell)).forEach((cell) => {
        const key = String(cell.standardId);
        need.set(key, (need.get(key) || new Set()).add(String(cell.studentId)));
    });
    return standards
        .filter((standard) => need.has(String(standard._id)) && !have.has(String(standard._id)))
        .map((standard) => ({ _id: String(standard._id), code: standard.code, name: standard.name, students: need.get(String(standard._id)).size }))
        .sort((a, b) => b.students - a.students || a.name.localeCompare(b.name));
};

// Which classes and subjects this person may change, as "class:subject".
const teachingKeys = async (req) => new Set((await listTeachingClasses(req))
    .flatMap((row) => row.subjects.map((subject) => `${row._id}:${subject._id}`)));

/**
 * The questions students practise for one standard. A question from another
 * section shows where it comes from, and can be changed only by its teacher.
 */
export const listPublishedQuestions = async (req, { classId, subjectId, standardId }) => {
    const { classDoc } = await requireTeaching(req, classId, subjectId);
    if (!mongoose.isValidObjectId(standardId)) fail(400, 'STANDARD_NOT_FOUND', 'Choose a standard from the list.');
    const { packs } = await loadClassPacks({ schoolId: req.schoolId, classes: [classDoc], subjectId });
    const found = uniqueQuestions(packs).filter(({ item }) => String(item.standardId || '') === String(standardId));
    const isOwn = (pack) => (pack.classIds || []).map(String).includes(String(classId));
    const elsewhere = found.filter(({ pack }) => !isOwn(pack));
    const [mine, sections] = elsewhere.length === 0 ? [new Set(), []] : await Promise.all([
        teachingKeys(req),
        Class.find({ _id: { $in: elsewhere.flatMap(({ pack }) => pack.classIds || []) }, school: req.schoolId }).select('name').lean()
    ]);
    const nameBy = new Map(sections.map((row) => [String(row._id), row.name]));
    return found.reverse().map(({ item, pack }) => {
        const from = isOwn(pack) ? null : String(pack.classIds?.[0] || '');
        return {
            packId: String(pack._id),
            itemId: item.externalId,
            standardId: String(item.standardId),
            fromClass: from ? nameBy.get(from) || '' : '',
            canChange: from === null || mine.has(`${from}:${pack.subject}`),
            ...fieldsFromItem(item)
        };
    });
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

// The same question may sit in another file, or in another section of the
// grade. Students see it once, so a change has to reach every copy its teacher
// may change; without that the old one would simply take its place.
const changeCopies = async (req, { pack, item, classDoc }, change) => {
    const key = questionKeyOf(item);
    const [{ packs }, mine] = await Promise.all([
        loadClassPacks({ schoolId: req.schoolId, classes: [classDoc], subjectId: pack.subject }),
        teachingKeys(req)
    ]);
    for (const other of packs) {
        const items = other.publishedRevision?.items || [];
        const allowed = (other.classIds || []).map(String).includes(String(classDoc._id)) || mine.has(`${other.classIds?.[0]}:${other.subject}`);
        if (String(other._id) === String(pack._id) || !allowed || !items.some((entry) => questionKeyOf(entry) === key)) continue;
        await saveItems(req, other, items.flatMap((entry) => (questionKeyOf(entry) === key ? change(entry) : [entry])));
    }
};

export const removePublishedQuestion = async (req, packId, itemId) => {
    const { pack, items, index, classDoc } = await loadPublishedPack(req, packId, itemId);
    const item = items[index];
    await saveItems(req, pack, items.filter((entry) => questionKeyOf(entry) !== questionKeyOf(item)));
    await changeCopies(req, { pack, item, classDoc }, () => []);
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
    const changed = (entry) => ({ ...item, externalId: entry.externalId, standardId: standard._id, sourceRef: entry.sourceRef });
    await saveItems(req, pack, items.map((entry, position) => (position === index ? changed(entry) : entry)));
    await changeCopies(req, { pack, item: current, classDoc }, (entry) => [changed(entry)]);
    return { question: { packId, itemId, standardId: String(standard._id), ...fieldsFromItem(item) }, problems: [] };
};
