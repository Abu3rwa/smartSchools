// Which published questions a class can practise: its own, and the ones made
// for other sections of the same grade and subject. Every page that lists or
// counts a class's questions asks here, so they always agree.
import GamePack from '../../models/GamePack.js';
import { packFitsGrades } from './gradeAccess.js';
import { questionKeyOf } from './questionFields.js';

const id = (value) => String(value?._id || value || '');

const ownPack = (pack, classDoc) => (pack.classIds || []).some((classId) => id(classId) === id(classDoc));

// Another section's subject counts only where the class takes it too. A class
// with no subjects written on it is not held back.
const takesSubject = (classDoc, subjectId) => {
    const taught = (classDoc.subjects || []).map((entry) => id(entry.subject));
    return taught.length === 0 || taught.includes(id(subjectId));
};

export const packIsForClass = (pack, classDoc) => ownPack(pack, classDoc)
    || (packFitsGrades(pack, [classDoc.grade]) && takesSubject(classDoc, pack.subject));

/** One entry per question, whatever number of files or sections it came from. */
export const uniqueQuestions = (packs) => {
    const byKey = new Map();
    packs.forEach((pack) => (pack.publishedRevision?.items || []).forEach((item) => {
        const key = questionKeyOf(item);
        if (!byKey.has(key)) byKey.set(key, { key, item, pack });
    }));
    return [...byKey.values()];
};

export const countByStandard = (questions) => questions.reduce((counts, { item }) => {
    const key = id(item.standardId);
    return counts.set(key, (counts.get(key) || 0) + 1);
}, new Map());

/**
 * The packs of these classes, their own first. `otherGrades` holds the rest of
 * the school's packs for the same subjects, only when asked for.
 */
export const loadClassPacks = async ({ schoolId, classes, subjectId = null, otherGrades = false }) => {
    if (classes.length === 0) return { packs: [], others: [] };
    // First a light look at every pack, then the questions of the right ones.
    const all = await GamePack.find({
        school: schoolId, origin: 'publish', status: 'published', ...(subjectId ? { subject: subjectId } : {})
    }).select('subject gradeLevels classIds').lean();
    const mine = all.filter((pack) => classes.some((classDoc) => packIsForClass(pack, classDoc)));
    const mineIds = new Set(mine.map(id));
    const subjects = new Set(mine.map((pack) => id(pack.subject)));
    const rest = otherGrades
        ? all.filter((pack) => !mineIds.has(id(pack)) && subjects.has(id(pack.subject)) && !packFitsGrades(pack, classes.map((row) => row.grade)))
        : [];
    if (mine.length === 0) return { packs: [], others: [] };
    const loaded = await GamePack.find({ _id: { $in: [...mine, ...rest].map((pack) => pack._id) }, school: schoolId })
        .select('subject gradeLevels classIds publishedRevision.version publishedRevision.items createdAt')
        .sort({ createdAt: 1 }).lean();
    const isOwn = (pack) => classes.some((classDoc) => ownPack(pack, classDoc));
    const shared = loaded.filter((pack) => mineIds.has(id(pack)));
    return {
        packs: [...shared.filter(isOwn), ...shared.filter((pack) => !isOwn(pack))],
        others: loaded.filter((pack) => !mineIds.has(id(pack)))
    };
};

export const classHasQuestions = async (scope) => {
    const { packs } = await loadClassPacks(scope);
    return packs.some((pack) => (pack.publishedRevision?.items || []).some((item) => item.standardId));
};
