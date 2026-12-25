// The student's SkillPath: what today's practice holds, and the page around it.
import mongoose from 'mongoose';
import Class from '../../models/Class.js';
import CurriculumMap from '../../models/CurriculumMap.js';
import GameAttempt from '../../models/GameAttempt.js';
import GameClassSetting from '../../models/GameClassSetting.js';
import GamePack from '../../models/GamePack.js';
import GameProfile from '../../models/GameProfile.js';
import GameSession from '../../models/GameSession.js';
import Standard from '../../models/Standard.js';
import Student from '../../models/Student.js';
import Subject from '../../models/Subject.js';
import { dateKeyFor, weekKeyForDateKey } from '../languageGameScoring.js';
import { getUnitStandards, getUnitWeekRange, schoolWeekOf } from '../curriculumLoop/unitLookup.js';
import { normalizeStandardCode } from '../curriculumLoop/csvImport/curriculumCsvStandardMatcher.js';
import { fail } from './access.js';
import { chooseDailyQuestions, describeChoice } from './dailySelection.js';
import { packFitsGrades, studentClassIds } from './gradeAccess.js';
import { cleanQuestionText, questionKeyOf } from './questionFields.js';
import { CLASS_GOAL_PER_STUDENT, DAILY_QUESTIONS, SKILL_WORDS, skillWordRank } from './rules.js';
import { leaderboardIsOn, loadSchoolRules } from './schoolRules.js';
import { schoolTimeZone, thisWeek } from './schoolWeek.js';
import { loadQuickCheckQuestions } from './seenQuestions.js';
import { studentSkillName } from './skillNames.js';
import { loadSkillWords } from './standardProgress.js';
import { loadTeacherPractice } from './teacherPractice.js';

const id = (value) => String(value?._id || value || '');

/** Only classes the student is in now: the current one, or else the active ones. */
export const classesOf = async (student, schoolId) => {
    const ids = studentClassIds(student);
    if (ids.length === 0) return [];
    const classes = await Class.find({ _id: { $in: ids }, school: schoolId }).select('name section grade academicYear isActive createdAt').lean();
    const current = classes.filter((row) => id(row) === id(student.currentClass));
    return current.length > 0 ? current : classes.filter((row) => row.isActive !== false);
};

/** The standards of the unit being taught now, or none when nobody set one. */
const currentUnitStandards = async ({ schoolId, classDoc, subjectId, school, now }) => {
    const map = await CurriculumMap.findOne({
        school: schoolId, academicYear: classDoc.academicYear, classId: classDoc._id, subject: subjectId, isCurrent: true
    }).select('currentUnitKey academicYear sections.unitKey sections.items.startWeek sections.items.endWeek sections.items.standards').lean();
    if (!map) return { ids: [], codes: [] };
    let unit = (map.sections || []).find((section) => map.currentUnitKey && section.unitKey === map.currentUnitKey);
    if (!unit) {
        const week = schoolWeekOf({ academicYear: map.academicYear, school, now });
        unit = (map.sections || []).find((section) => {
            const { startWeek, endWeek } = getUnitWeekRange(section);
            return week && startWeek && endWeek && week >= startWeek && week <= endWeek;
        });
    }
    const standards = getUnitStandards(unit || {});
    return { ids: standards.map((standard) => id(standard.id)).filter(Boolean), codes: standards.map((standard) => standard.code).filter(Boolean) };
};

const loadPacks = async ({ schoolId, classes, rules, subjectId = null }) => {
    const base = { school: schoolId, origin: 'publish', status: 'published', ...(subjectId ? { subject: subjectId } : {}) };
    const fields = 'subject gradeLevels classIds publishedRevision.version publishedRevision.items createdAt';
    const own = await GamePack.find({ ...base, classIds: { $in: classes.map((row) => row._id) } }).select(fields).sort({ createdAt: 1 }).lean();
    if (rules.ownGradeOnly) return { own, others: [] };
    // The school lets students go on to other grades: only to fill a practice
    // their own class has too few questions for.
    const subjects = [...new Set(own.map((pack) => id(pack.subject)))];
    const others = await GamePack.find({ ...base, subject: subjectId || { $in: subjects }, classIds: { $nin: classes.map((row) => row._id) } })
        .select(fields).sort({ createdAt: 1 }).lean();
    return { own, others: others.filter((pack) => !packFitsGrades(pack, classes.map((row) => row.grade))) };
};

/** One entry per question, whatever number of files it came in. */
const questionsOf = ({ own, others }, hidden) => {
    const byKey = new Map();
    const add = (pack, otherGrade) => (pack.publishedRevision?.items || []).forEach((item) => {
        if (!item.standardId || hidden.has(cleanQuestionText(item.prompt))) return;
        const key = questionKeyOf(item);
        if (byKey.has(key)) return;
        byKey.set(key, { key, item, standardId: id(item.standardId), passage: item.passage || '', pack: pack._id, subject: pack.subject, otherGrade });
    });
    own.forEach((pack) => add(pack, false));
    others.forEach((pack) => add(pack, true));
    return [...byKey.values()];
};

const loadLastTries = async ({ schoolId, studentId, standardIds }) => {
    const rows = await GameAttempt.find({ school: schoolId, student: studentId, standardId: { $in: standardIds } })
        .select('questionKey correct answeredAt')
        .sort({ answeredAt: 1 })
        .lean();
    return new Map(rows.filter((row) => row.questionKey).map((row) => [row.questionKey, { correct: row.correct, at: row.answeredAt }]));
};

/** Everything today's practice of one student can be made from. */
const loadPractice = async (req, student, { subjectId = null, now }) => {
    const schoolId = req.schoolId;
    const [classes, rules] = await Promise.all([classesOf(student, schoolId), loadSchoolRules(schoolId)]);
    const [packs, hidden] = classes.length === 0 ? [{ own: [], others: [] }, new Set()] : await Promise.all([
        loadPacks({ schoolId, classes, rules, subjectId }),
        loadQuickCheckQuestions({ schoolId, studentId: student._id, now })
    ]);
    const questions = questionsOf(packs, hidden);
    const standardIds = [...new Set(questions.map((question) => question.standardId))];
    const [standards, lastTry] = await Promise.all([
        standardIds.length > 0 ? Standard.find({ _id: { $in: standardIds }, school: schoolId }).select('code name description subject').lean() : [],
        standardIds.length > 0 ? loadLastTries({ schoolId, studentId: student._id, standardIds }) : new Map()
    ]);
    return { classes, rules, questions, standards, lastTry };
};

const unitStandardIdsOf = async ({ req, classes, subjectId, standards, now }) => {
    const found = (await Promise.all(classes.map((classDoc) => (
        currentUnitStandards({ schoolId: req.schoolId, classDoc, subjectId, school: req.school, now })
    )))).flat();
    const ids = new Set(found.flatMap((unit) => unit.ids));
    const codes = new Set(found.flatMap((unit) => unit.codes));
    return standards.filter((standard) => ids.has(id(standard)) || codes.has(normalizeStandardCode(standard.code))).map(id);
};

/* ------------------------------------------------------------------ */
/* The page                                                            */
/* ------------------------------------------------------------------ */

export const classGoalFor = async ({ schoolId, classDoc, now = new Date() }) => {
    const [students, week] = await Promise.all([
        Student.find({ school: schoolId, status: 'active', currentClass: classDoc._id }).select('_id').lean(),
        thisWeek(now)
    ]);
    if (students.length === 0) return null;
    const answered = await GameAttempt.countDocuments({
        school: schoolId, student: { $in: students.map((row) => row._id) }, answeredAt: { $gte: week.start, $lt: week.end }
    });
    return { answered, goal: students.length * CLASS_GOAL_PER_STUDENT };
};

export const weekView = async (profile, now = new Date()) => {
    const today = dateKeyFor(now, await schoolTimeZone());
    const week = weekKeyForDateKey(today);
    const days = (profile?.practiceDays || []).filter((day) => weekKeyForDateKey(day) === week);
    return { days: days.length, goal: profile?.weeklyGoalDays || 3, practisedToday: days.includes(today) };
};

export const studentToday = async (req, student, { now = new Date() } = {}) => {
    const schoolId = req.schoolId;
    const { classes, rules, questions, standards, lastTry } = await loadPractice(req, student, { now });
    const subjectIds = [...new Set(questions.filter((question) => !question.otherGrade).map((question) => id(question.subject)))];
    const [subjects, words, open, profile, week, fromTeacher, classSettings] = await Promise.all([
        subjectIds.length > 0 ? Subject.find({ _id: { $in: subjectIds } }).select('name nameAr').lean() : [],
        loadSkillWords({ schoolId, studentId: student._id, standardIds: standards.map((standard) => standard._id) }),
        GameSession.find({ school: schoolId, student: student._id, mode: 'daily', status: 'in_progress' })
            .select('subject focusStandard answeredCount items.externalId updatedAt').sort({ updatedAt: -1 }).lean(),
        GameProfile.findOne({ student: student._id }).lean(),
        thisWeek(now),
        loadTeacherPractice({ schoolId, studentId: student._id, classIds: classes.map((row) => row._id), now }),
        GameClassSetting.find({ school: schoolId, class: { $in: classes.map((row) => row._id) } }).lean()
    ]);

    const views = await Promise.all(subjects.map(async (subject) => {
        const subjectId = id(subject);
        const mine = questions.filter((question) => id(question.subject) === subjectId);
        const own = mine.filter((question) => !question.otherGrade);
        const ownStandards = standards.filter((standard) => own.some((question) => question.standardId === id(standard)));
        const unitIds = await unitStandardIdsOf({ req, classes, subjectId, standards: ownStandards, now });
        const chosen = chooseDailyQuestions({ questions: mine, lastTry, unitStandardIds: unitIds, now, rng: () => 0.5 });
        const resumed = open.find((session) => id(session.subject) === subjectId && !session.focusStandard);
        const lastPractisedAt = ownStandards.map((standard) => words.get(id(standard))?.lastPractisedAt).filter(Boolean)
            .sort((a, b) => new Date(b) - new Date(a))[0] || null;
        return {
            _id: subjectId,
            name: subject.name,
            nameAr: subject.nameAr || '',
            lastPractisedAt,
            practice: describeChoice(chosen, lastTry),
            openSession: resumed ? { _id: id(resumed), answered: resumed.answeredCount, total: resumed.items.length } : null,
            skills: ownStandards.map((standard) => {
                const word = words.get(id(standard))?.word || SKILL_WORDS.NOT_STARTED;
                return {
                    _id: id(standard),
                    name: studentSkillName(standard),
                    word,
                    flags: skillWordRank(word),
                    inUnit: unitIds.includes(id(standard)),
                    questions: own.filter((question) => question.standardId === id(standard)).length
                };
            }).sort((a, b) => Number(b.inUnit) - Number(a.inUnit))
        };
    }));
    // The subject practised least recently comes first.
    views.sort((a, b) => new Date(a.lastPractisedAt || 0) - new Date(b.lastPractisedAt || 0) || a.name.localeCompare(b.name));

    const settingBy = new Map(classSettings.map((row) => [id(row.class), row]));
    return {
        student: { firstName: student.firstName || '' },
        practiceSize: DAILY_QUESTIONS,
        subjects: views,
        week: { ...(await weekView(profile, now)), endsAt: week.end },
        classGoal: rules.classGoal && classes[0] && questions.length > 0 ? await classGoalFor({ schoolId, classDoc: classes[0], now }) : null,
        fromTeacher,
        leaderboard: classes.some((classDoc) => leaderboardIsOn({ rules, classDoc, classSetting: settingBy.get(id(classDoc)) || null }))
    };
};

/* ------------------------------------------------------------------ */
/* Starting                                                            */
/* ------------------------------------------------------------------ */

/** Opens today's practice, or the one already open. */
export const startDailyPractice = async (req, student, { subjectId, standardId } = {}, { now = new Date(), rng = Math.random } = {}) => {
    if (!mongoose.isValidObjectId(subjectId)) fail(400, 'CHOOSE_SUBJECT', 'Choose a subject first.');
    if (standardId && !mongoose.isValidObjectId(standardId)) fail(400, 'STANDARD_NOT_FOUND', 'Choose a skill from the list.');
    const openKey = standardId ? `skill:${standardId}` : `daily:${subjectId}`;
    const findOpen = () => GameSession.findOne({ school: req.schoolId, student: student._id, openKey });
    const open = await findOpen();
    if (open) return { session: open, resumed: true };

    const { classes, questions, standards, lastTry } = await loadPractice(req, student, { subjectId, now });
    const usable = questions.filter((question) => !standardId || question.standardId === String(standardId));
    // The page only offers what the class has; an id from elsewhere finds nothing.
    if (!usable.some((question) => !question.otherGrade)) fail(404, 'NO_QUESTIONS', 'There are no questions to practise yet.');
    const unitStandardIds = await unitStandardIdsOf({ req, classes, subjectId, standards, now });
    const chosen = chooseDailyQuestions({ questions: usable, lastTry, unitStandardIds, now, rng });
    const words = await loadSkillWords({ schoolId: req.schoolId, studentId: student._id, standardIds: [...new Set(chosen.map((question) => question.standardId))] });

    try {
        const session = await GameSession.create({
            school: req.schoolId,
            student: student._id,
            mode: 'daily',
            showAnswersAfter: false,
            subject: subjectId,
            classId: classes[0]?._id || null,
            focusStandard: standardId || null,
            openKey,
            wordsAtStart: [...new Set(chosen.map((question) => question.standardId))]
                .map((standard) => ({ standard, word: words.get(standard)?.word || SKILL_WORDS.NOT_STARTED })),
            items: chosen.map(({ item, key, pack, subject }) => ({
                ...item,
                // Ids are only unique inside one pack.
                externalId: key,
                questionKey: key,
                pack,
                subject
            }))
        });
        return { session, resumed: false };
    } catch (error) {
        if (error?.code !== 11000) throw error;
        const already = await findOpen();
        if (!already) throw error;
        return { session: already, resumed: true };
    }
};
