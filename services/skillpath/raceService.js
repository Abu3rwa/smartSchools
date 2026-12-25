// The student's leaderboard: this week's race in their own class. The place is
// worked out here, and only the rows the page shows leave the server.
import mongoose from 'mongoose';
import GameClassSetting from '../../models/GameClassSetting.js';
import GamePack from '../../models/GamePack.js';
import GameProfile from '../../models/GameProfile.js';
import GameRewardEvent from '../../models/GameRewardEvent.js';
import GameTeacherReward from '../../models/GameTeacherReward.js';
import Student from '../../models/Student.js';
import Subject from '../../models/Subject.js';
import logger from '../../utils/logger.js';
import {
    accuracyFor,
    displayNameFor,
    leaderboardMatch,
    rankRows,
    rowsForStudent,
    settlePreviousPodium,
    TIE_BREAK_MIN_ATTEMPTS,
    windowBoundsFor
} from '../languageGameLeaderboard.js';
import { XP_DAILY_SUBJECT_CAP, XP_RULES } from '../languageGameScoring.js';
import { leaderboardIsOn, loadSchoolRules } from './schoolRules.js';
import { schoolTimeZone } from './schoolWeek.js';
import { classesOf, classGoalFor, weekView } from './todayService.js';

const id = (value) => String(value?._id || value || '');

/** The page's rules box shows these, so it can never differ from the scoring. */
export const POINT_RULES = Object.freeze({
    firstTime: XP_RULES.correctFirstAttempt,
    again: XP_RULES.correctLaterAttempt,
    notRight: XP_RULES.honestMiss,
    dailyLimit: XP_DAILY_SUBJECT_CAP,
    tieAnswers: TIE_BREAK_MIN_ATTEMPTS
});

/** "Grade 5-Z" with section "Z" is class "5-Z"; "Grade 5" with "Z" is too. */
export const shortClassName = ({ name = '', section = '' } = {}) => {
    const short = String(name).trim().replace(/^(grade|class|الصف)\s+/i, '');
    const letter = String(section || '').trim();
    const parts = short.toLowerCase().split(/[^\p{L}\p{N}]+/u);
    const saysIt = !letter
        || parts.slice(1).includes(letter.toLowerCase())
        || new RegExp(`^\\d+${letter.replace(/[^\p{L}\p{N}]/gu, '')}$`, 'iu').test(parts[0]);
    return saysIt ? short : `${short}-${letter}`;
};

/** What the student can do next, from the places around them. */
export const nextStep = (ranked, studentId) => {
    const placed = ranked.filter((row) => row.xp > 0);
    const index = placed.findIndex((row) => row.studentId === String(studentId));
    if (index < 0) return { kind: 'start' };
    if (index === 0) {
        if (placed.length === 1) return { kind: 'alone' };
        const points = placed[0].xp - placed[1].xp;
        return points > 0 ? { kind: 'front', points } : { kind: 'frontTie' };
    }
    const points = placed[index - 1].xp - placed[index].xp;
    return points > 0 ? { kind: 'gap', points, place: index } : { kind: 'tie' };
};

/** Rows as the page draws them: no ids, and where places were left out. */
export const raceRows = (ranked, studentId) => {
    let before = 0;
    const placedCount = ranked.filter((row) => row.xp > 0).length;
    return rowsForStudent(ranked, studentId).map((row) => {
        const me = row.studentId === String(studentId);
        const place = row.xp > 0 ? row.rank : null;
        const skipped = place ? place > before + 1 : placedCount > before;
        before = place || before;
        return { place, name: row.displayName, points: row.xp, me, skipped };
    });
};

/** Points of the week, one row per student with their subjects. */
const loadWeekPoints = async ({ schoolId, classId, bounds }) => {
    const rows = await GameRewardEvent.aggregate([
        { $match: leaderboardMatch({ schoolId, classId, bounds }) },
        {
            $group: {
                _id: { student: '$student', subject: '$subject' },
                xp: { $sum: '$amount' },
                attempts: { $sum: '$attempts' },
                correct: { $sum: '$correct' }
            }
        }
    ]);
    const byStudent = new Map();
    for (const row of rows) {
        const key = id(row._id.student);
        const total = byStudent.get(key) || { studentId: key, xp: 0, attempts: 0, correct: 0, subjects: [] };
        total.xp += row.xp;
        total.attempts += row.attempts;
        total.correct += row.correct;
        if (row.xp > 0) total.subjects.push({ subject: row._id.subject ? id(row._id.subject) : null, points: row.xp });
        byStudent.set(key, total);
    }
    return byStudent;
};

const namedSubjects = async (rows) => {
    const ids = rows.map((row) => row.subject).filter(Boolean);
    const subjects = ids.length > 0 ? await Subject.find({ _id: { $in: ids } }).select('name nameAr').lean() : [];
    const byId = new Map(subjects.map((subject) => [id(subject), subject]));
    return rows
        .map((row) => ({ name: byId.get(row.subject)?.name || '', nameAr: byId.get(row.subject)?.nameAr || '', points: row.points }))
        .sort((a, b) => b.points - a.points || a.name.localeCompare(b.name));
};

// Last week never changes once it is over, so one check a week for each class
// is enough while this server runs. The awards themselves stay unique.
const settled = new Set();
const settleLastWeek = async ({ schoolId, classId, bounds, now, timeZone }) => {
    const key = `${id(schoolId)}:${id(classId)}:${bounds.periodKey}`;
    if (settled.has(key)) return;
    if (settled.size > 5000) settled.clear();
    settled.add(key);
    try {
        await settlePreviousPodium({ schoolId, scope: 'class', classId, subjectId: undefined, subjectCode: 'all', window: 'week', now, timeZone });
    } catch (error) {
        // The student's page is not the place to fail for last week's badges.
        settled.delete(key);
        logger.error('SkillPath: last week’s places were not settled', error);
    }
};

export const studentRace = async (req, student, { now = new Date() } = {}) => {
    const schoolId = req.schoolId;
    const classes = await classesOf(student, schoolId);
    const classDoc = classes[0];
    if (!classDoc) return { available: false, reason: 'no_class' };

    const [rules, classSetting, timeZone] = await Promise.all([
        loadSchoolRules(schoolId),
        GameClassSetting.findOne({ school: schoolId, class: classDoc._id }).lean(),
        schoolTimeZone()
    ]);
    const className = shortClassName(classDoc);
    if (!leaderboardIsOn({ rules, classSetting, classDoc })) return { available: false, reason: 'class_disabled', className };

    const bounds = windowBoundsFor('week', now, timeZone);
    const me = id(student);
    const [points, profile, questions, reward, goal] = await Promise.all([
        loadWeekPoints({ schoolId, classId: classDoc._id, bounds }),
        GameProfile.findOne({ student: student._id }).select('practiceDays weeklyGoalDays streakWeeks').lean(),
        GamePack.exists({
            school: schoolId, origin: 'publish', status: 'published',
            classIds: { $in: classes.map((row) => row._id) },
            'publishedRevision.items': { $elemMatch: { standardId: { $ne: null } } }
        }),
        GameTeacherReward.findOne({ school: schoolId, student: student._id }).select('note createdAt').sort({ createdAt: -1 }).lean(),
        rules.classGoal ? classGoalFor({ schoolId, classDoc, now }) : null,
        settleLastWeek({ schoolId, classId: classDoc._id, bounds, now, timeZone })
    ]);

    const mine = points.get(me) || { studentId: me, xp: 0, attempts: 0, correct: 0, subjects: [] };
    points.set(me, mine);
    const [names, subjects] = await Promise.all([
        Student.find({ _id: { $in: [...points.keys()].map((key) => new mongoose.Types.ObjectId(key)) } }).select('firstName lastName').lean(),
        namedSubjects(mine.subjects)
    ]);
    const nameBy = new Map(names.map((row) => [id(row), displayNameFor(row, true)]));
    const ranked = rankRows([...points.values()]
        .filter((row) => nameBy.has(row.studentId))
        .map((row) => ({ ...row, displayName: nameBy.get(row.studentId) })));
    const rows = raceRows(ranked, me);

    return {
        available: true,
        className,
        place: rows.find((row) => row.me)?.place || null,
        next: nextStep(ranked, me),
        canPractice: Boolean(questions),
        week: await weekView(profile, now),
        reward: reward ? { note: reward.note, givenAt: reward.createdAt } : null,
        rows,
        points: {
            total: mine.xp,
            subjects,
            rightPercent: accuracyFor(mine.correct, mine.attempts),
            weeksInARow: profile?.streakWeeks || 0
        },
        classGoal: goal && (questions || goal.answered > 0) ? goal : null,
        rules: POINT_RULES
    };
};
