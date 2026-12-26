// The student's SkillPath: what today's practice holds, and the page around it.
import mongoose from 'mongoose';
import Class from '../../models/Class.js';
import GameAttempt from '../../models/GameAttempt.js';
import GameClassSetting from '../../models/GameClassSetting.js';
import GameProfile from '../../models/GameProfile.js';
import GameSession from '../../models/GameSession.js';
import Standard from '../../models/Standard.js';
import Student from '../../models/Student.js';
import Subject from '../../models/Subject.js';
import { dateKeyFor, weekKeyForDateKey } from '../languageGameScoring.js';
import logger from '../../utils/logger.js';
import { getStandardsToPractise } from '../studentSkillsService.js';
import { fail } from './access.js';
import { chooseDailyQuestions, describeChoice } from './dailySelection.js';
import { loadClassPacks, uniqueQuestions } from './classPacks.js';
import { studentClassIds } from './gradeAccess.js';
import { cleanQuestionText } from './questionFields.js';
import { CLASS_GOAL_PER_STUDENT, DAILY_QUESTIONS, SKILL_STATUS, SKILL_WORDS, SKILLS_TO_SUGGEST, skillStatusFor, skillWordRank } from './rules.js';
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
    const classes = await Class.find({ _id: { $in: ids }, school: schoolId }).select('name section grade academicYear isActive subjects.subject createdAt').lean();
    const current = classes.filter((row) => id(row) === id(student.currentClass));
    return current.length > 0 ? current : classes.filter((row) => row.isActive !== false);
};

/** One entry per question, whatever number of files it came in. */
const questionsOf = ({ packs, others }, hidden) => {
    const view = (otherGrade) => ({ key, item, pack }) => ({
        key, item, standardId: id(item.standardId), passage: item.passage || '', pack: pack._id, subject: pack.subject, otherGrade
    });
    const mine = uniqueQuestions(packs);
    const known = new Set(mine.map((question) => question.key));
    return [...mine.map(view(false)), ...uniqueQuestions(others).filter((question) => !known.has(question.key)).map(view(true))]
        .filter(({ item }) => item.standardId && !hidden.has(cleanQuestionText(item.prompt)));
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
    const [packs, hidden] = classes.length === 0 ? [{ packs: [], others: [] }, new Set()] : await Promise.all([
        // The school may let students go on to other grades: only to fill a
        // practice their own grade has too few questions for.
        loadClassPacks({ schoolId, classes, subjectId, otherGrades: !rules.ownGradeOnly }),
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

/**
 * What the student still needs help with, from the same rules as the teacher's
 * grid. Practice never waits for it: without an answer the mix is even.
 */
const standardsToPractise = async ({ req, student, classes, subjectId, now }) => {
    try {
        const found = await Promise.all(classes.map((classDoc) => getStandardsToPractise({
            schoolId: req.schoolId,
            school: req.school,
            schoolAcademicYear: req.schoolAcademicYear,
            studentId: student._id,
            classId: classDoc._id,
            subjectId,
            academicYear: classDoc.academicYear,
            now
        })));
        const notYet = [...new Set(found.flatMap((row) => row.notYet))];
        const almost = [...new Set(found.flatMap((row) => row.almost))].filter((standard) => !notYet.includes(standard));
        const met = [...new Set(found.flatMap((row) => row.met || []))].filter((standard) => !notYet.includes(standard) && !almost.includes(standard));
        return { notYet, almost, met };
    } catch (error) {
        logger.warn('skillpath_needs_failed', { subjectId, error: error?.message || String(error) });
        return { notYet: [], almost: [], met: [] };
    }
};

const classWorkOf = (standardId, { notYet, almost, met }) => {
    if (notYet.includes(standardId)) return 'not_yet';
    if (almost.includes(standardId)) return 'almost';
    return met.includes(standardId) ? 'met' : null;
};

// A question the student got wrong on the newest first try comes back.
const stateOf = (question, lastTry) => {
    const last = lastTry.get(question.key);
    if (!last) return 'new';
    return last.correct ? 'right' : 'again';
};

const STATUS_ORDER = [SKILL_STATUS.NOT_YET, SKILL_STATUS.ALMOST, SKILL_STATUS.NEW, SKILL_STATUS.STRONG];

/** Every skill of one subject with questions to practise, the needed ones first. */
const skillsOf = ({ questions, standards, words, needs, lastTry }) => {
    const order = [...needs.notYet, ...needs.almost].filter((standardId) => questions.some((question) => question.standardId === standardId));
    const suggested = new Set(order.slice(0, SKILLS_TO_SUGGEST));
    const placeOf = (skill) => (order.includes(skill._id) ? order.indexOf(skill._id) : order.length);
    return standards.map((standard) => {
        const standardId = id(standard);
        const states = questions.filter((question) => question.standardId === standardId).map((question) => stateOf(question, lastTry));
        const word = words.get(standardId)?.word || SKILL_WORDS.NOT_STARTED;
        const count = (state) => states.filter((entry) => entry === state).length;
        return {
            _id: standardId,
            name: studentSkillName(standard),
            status: skillStatusFor({ classWork: classWorkOf(standardId, needs), word }),
            word,
            flags: skillWordRank(word),
            practiseMore: suggested.has(standardId),
            questions: states.length,
            right: count('right'),
            again: count('again'),
            fresh: count('new')
        };
    })
        .filter((skill) => skill.questions > 0)
        .sort((a, b) => STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status) || placeOf(a) - placeOf(b) || a.name.localeCompare(b.name));
};

// The one skill most of a practice is about, when the student needs it.
const focusOf = (chosen, needs, standards) => {
    const counts = new Map();
    chosen.forEach((question) => counts.set(question.standardId, (counts.get(question.standardId) || 0) + 1));
    const [standardId, count] = [...counts].sort((a, b) => b[1] - a[1])[0] || [];
    if (!standardId || count * 2 <= chosen.length || ![...needs.notYet, ...needs.almost].includes(standardId)) return '';
    return studentSkillName(standards.find((standard) => id(standard) === standardId));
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
        const needs = await standardsToPractise({ req, student, classes, subjectId, now });
        const chosen = chooseDailyQuestions({ questions: mine, lastTry, notYet: needs.notYet, almost: needs.almost, now, rng: () => 0.5 });
        const resumed = open.find((session) => id(session.subject) === subjectId && !session.focusStandard);
        const lastPractisedAt = [...new Set(own.map((question) => question.standardId))]
            .map((standardId) => words.get(standardId)?.lastPractisedAt).filter(Boolean)
            .sort((a, b) => new Date(b) - new Date(a))[0] || null;
        return {
            _id: subjectId,
            name: subject.name,
            nameAr: subject.nameAr || '',
            lastPractisedAt,
            practice: { ...describeChoice(chosen, lastTry), focus: focusOf(chosen, needs, standards) },
            openSession: resumed ? { _id: id(resumed), answered: resumed.answeredCount, total: resumed.items.length } : null,
            skills: skillsOf({ questions: own, standards, words, needs, lastTry })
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

/**
 * Every question of one subject, for the page where a student looks through
 * them. Only the words of the question leave the server: no answer, no choice
 * marked as right, no hint and no explanation.
 */
export const studentQuestions = async (req, student, { subjectId } = {}, { now = new Date() } = {}) => {
    if (subjectId && !mongoose.isValidObjectId(subjectId)) fail(400, 'CHOOSE_SUBJECT', 'Choose a subject first.');
    const { classes, questions: found, standards, lastTry } = await loadPractice(req, student, { now });
    const all = found.filter((question) => !question.otherGrade);
    const subjects = await Subject.find({ _id: { $in: [...new Set(all.map((question) => id(question.subject)))] } }).select('name nameAr').lean();
    subjects.sort((a, b) => a.name.localeCompare(b.name));
    const chosen = subjects.find((subject) => id(subject) === String(subjectId || '')) || subjects[0] || null;
    const questions = all.filter((question) => id(question.subject) === id(chosen));
    const [needs, words] = await Promise.all([
        chosen ? standardsToPractise({ req, student, classes, subjectId: id(chosen), now }) : { notYet: [], almost: [], met: [] },
        loadSkillWords({ schoolId: req.schoolId, studentId: student._id, standardIds: [...new Set(questions.map((question) => question.standardId))] })
    ]);
    return {
        subjects: subjects.map((subject) => ({ _id: id(subject), name: subject.name, nameAr: subject.nameAr || '' })),
        subjectId: id(chosen),
        skills: skillsOf({ questions, standards, words, needs, lastTry }),
        questions: questions.map((question) => ({
            key: question.key, skillId: question.standardId, prompt: question.item.prompt, state: stateOf(question, lastTry)
        }))
    };
};

/* ------------------------------------------------------------------ */
/* Starting                                                            */
/* ------------------------------------------------------------------ */

/** Opens today's practice, one skill or one question, or the one already open. */
export const startDailyPractice = async (req, student, { subjectId, standardId, questionKey } = {}, { now = new Date(), rng = Math.random } = {}) => {
    if (!mongoose.isValidObjectId(subjectId)) fail(400, 'CHOOSE_SUBJECT', 'Choose a subject first.');
    if (standardId && !mongoose.isValidObjectId(standardId)) fail(400, 'STANDARD_NOT_FOUND', 'Choose a skill from the list.');
    if (questionKey && !/^[0-9a-f]{24}$/.test(String(questionKey))) fail(404, 'QUESTION_NOT_FOUND', 'This question was not found.');
    let openKey = standardId ? `skill:${standardId}` : `daily:${subjectId}`;
    if (questionKey) openKey = `question:${questionKey}`;
    const findOpen = () => GameSession.findOne({ school: req.schoolId, student: student._id, openKey });
    const open = await findOpen();
    if (open) return { session: open, resumed: true };

    const { classes, questions, lastTry } = await loadPractice(req, student, { subjectId, now });
    const usable = questions.filter((question) => (questionKey
        ? question.key === String(questionKey)
        : !standardId || question.standardId === String(standardId)));
    // The page only offers what the class has; an id from elsewhere finds nothing.
    if (!usable.some((question) => !question.otherGrade)) fail(404, 'NO_QUESTIONS', 'There are no questions to practise yet.');
    // One chosen skill or question needs no other choice.
    const needs = standardId || questionKey ? {} : await standardsToPractise({ req, student, classes, subjectId, now });
    const chosen = chooseDailyQuestions({ questions: usable, lastTry, notYet: needs.notYet, almost: needs.almost, now, rng });
    const words = await loadSkillWords({ schoolId: req.schoolId, studentId: student._id, standardIds: [...new Set(chosen.map((question) => question.standardId))] });

    try {
        const session = await GameSession.create({
            school: req.schoolId,
            student: student._id,
            mode: 'daily',
            showAnswersAfter: false,
            subject: subjectId,
            classId: classes[0]?._id || null,
            focusStandard: questionKey ? chosen[0].standardId : standardId || null,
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
