import { meetsAnchor } from './decisions/standardLevelPolicy.js';

const DEFAULT_LEVEL_COUNT = 4;
const QUIZ_LIMIT = 5;
const TEACHER_CHECK = 'teacher_check';
// Named in the footer of the evidence panel as "not included". A school can set
// any of them to count, and then the panel must not say so.
const EVERYDAY_WORK = ['classwork', 'homework'];

const toId = (value) => (value ? String(value) : '');

const levelNumber = (level) => {
    if (level === null || level === undefined || level === '') return null;
    const value = Number(level);
    return Number.isFinite(value) ? value : null;
};

// The same cuts as the "Reported level" view of Academic Excellence.
const levelName = (level, anchor) => {
    if (level <= 1) return 'beginning';
    if (level < anchor) return 'developing';
    return level === anchor ? 'meets' : 'exceeds';
};

const isEverydayWork = (source) => source.sourceType === 'live_lesson'
    || EVERYDAY_WORK.includes(String(source.workType || '').toLowerCase());

const newestFirst = (a, b) => new Date(b.date || 0) - new Date(a.date || 0);

/**
 * What a class's report card levels look like, from unit results that already
 * hold every reported level. It counts; it decides nothing. Quizzes keep their
 * source id here so marks can be looked up; `publicReport` takes it out.
 */
export const buildReportPicture = ({ cells = [], sources = [], policy = null } = {}) => {
    const levels = { beginning: 0, developing: 0, meets: 0, exceeds: 0 };
    const students = new Set();
    const standards = new Set();
    const anchor = meetsAnchor(policy?.levelCount || DEFAULT_LEVEL_COUNT);
    let scored = 0;
    let overrideCount = 0;

    for (const cell of cells) {
        const level = levelNumber(cell?.reported?.level);
        if (level === null) continue;
        levels[levelName(level, anchor)] += 1;
        scored += 1;
        students.add(toId(cell.studentId));
        standards.add(toId(cell.standardId));
        if (cell.reported.overridden) overrideCount += 1;
    }

    const counting = sources.filter((source) => source?.countsForReport);
    const quizzes = counting.filter((source) => source.sourceType !== TEACHER_CHECK).sort(newestFirst);

    return {
        levels,
        scored,
        studentCount: students.size,
        standardCount: standards.size,
        quizCount: quizzes.length,
        quizzes: quizzes.slice(0, QUIZ_LIMIT).map(({ sourceType, sourceId, title, date, marks }) => ({
            sourceType, sourceId, title, date: date || null, ...(marks ? { marks } : {})
        })),
        teacherCheckCount: counting.length - quizzes.length,
        overrideCount,
        includesEverydayWork: counting.some(isEverydayWork)
    };
};

/** The same count for each standard that has a level, in the order of `standards`. */
export const levelsByStandard = ({ cells = [], standards = [], policy = null } = {}) => standards
    .map((standard) => {
        const own = cells.filter((cell) => toId(cell?.standardId) === toId(standard.id));
        const { levels, scored } = buildReportPicture({ cells: own, policy });
        return { id: toId(standard.id), code: standard.code || '', name: standard.name || '', levels, scored };
    })
    .filter(({ scored }) => scored > 0);

/** The picture as the browser gets it: marks added, source ids left out. */
export const publicReport = (report, marksOf = () => null) => ({
    ...report,
    quizzes: report.quizzes.map(({ sourceId, marks, ...quiz }, index) => ({
        key: `quiz-${index + 1}`,
        ...quiz,
        ...(marks || marksOf({ sourceId, ...quiz }) || {
            studentCount: 0, averagePercent: null, averageMarks: null, maxMarks: null
        })
    }))
});
