// Points, practice days and badges for one answered question. They keep
// working in the background; the new student pages do not show the points.
import mongoose from 'mongoose';
import GameAssignment from '../../models/GameAssignment.js';
import GameAttempt from '../../models/GameAttempt.js';
import GamePack from '../../models/GamePack.js';
import GameProfile from '../../models/GameProfile.js';
import GameRewardEvent from '../../models/GameRewardEvent.js';
import GameSession from '../../models/GameSession.js';
import {
    awardedXpForDay,
    dateKeyFor,
    earnedBadges,
    mergeBadges,
    registerPracticeDay,
    xpForAttempt
} from '../languageGameScoring.js';
import { schoolTimeZone } from './schoolWeek.js';

// One award per answered item, so practice shows on the board and in the
// level while the session is still running. The unique key makes retries and
// duplicate submissions incapable of paying twice, and the daily subject cap
// still applies across every award of the day.
export const awardPracticeAnswer = async (req, student, session, itemId, graded) => {
    // Daily practice mixes packs: each question brings its own subject.
    const daily = session.mode === 'daily';
    const item = daily ? session.items.find((entry) => entry.externalId === itemId) : null;
    const pack = daily ? null : await GamePack.findOne({ _id: session.pack, school: req.schoolId }).select('subject').lean();
    const subject = (daily ? item?.subject : pack?.subject) || null;
    const timeZone = await schoolTimeZone();
    const dayKey = dateKeyFor(new Date(), timeZone);
    // A pack, or a daily question, the student already did earns the
    // later-attempt rate.
    const replay = daily ? Boolean(await GameAttempt.exists({
        student: student._id,
        questionKey: item?.questionKey,
        session: { $ne: session._id }
    })) : Boolean(await GameSession.exists({
        student: student._id,
        pack: session.pack,
        status: 'completed',
        _id: { $ne: session._id }
    }));
    const earned = xpForAttempt({ correct: graded.correct, firstAttempt: !replay });
    const usedTodayRows = await GameRewardEvent.aggregate([
        { $match: { school: new mongoose.Types.ObjectId(String(req.schoolId)), student: student._id, subject, dayKey } },
        { $group: { _id: null, total: { $sum: '$amount' } } }
    ]);
    const awarded = awardedXpForDay(earned, usedTodayRows[0]?.total || 0);

    let classes = [];
    if (session.assignment) {
        const assignment = await GameAssignment.findOne({ _id: session.assignment }).select('classIds').lean();
        classes = assignment?.classIds || [];
    }
    if (classes.length === 0) {
        classes = [student.currentClass, ...(student.enrolledClasses || [])].filter(Boolean);
    }
    classes = [...new Set(classes.map(String))];

    try {
        await GameRewardEvent.create({
            school: req.schoolId,
            student: student._id,
            source: 'practice',
            ruleKey: 'game-answer',
            amount: awarded,
            uniqueKey: `practice:${session._id}:${itemId}`,
            subject,
            classes,
            dayKey,
            attempts: 1,
            correct: graded.correct ? 1 : 0
        });
    } catch (error) {
        // This item was already paid (a retry, a duplicate submission, or the
        // completion catch-up); nothing new is owed.
        if (error?.code === 11000) return { xpEarned: 0 };
        throw error;
    }

    let profile = await GameProfile.findOne({ student: student._id });
    if (!profile) {
        profile = new GameProfile({ school: req.schoolId, student: student._id });
    }
    profile.xp += awarded;
    const dayState = registerPracticeDay(profile, dayKey);
    profile.practiceDays = dayState.practiceDays;
    profile.weeklyGoalDays = dayState.weeklyGoalDays;
    profile.lastQualifiedWeek = dayState.lastQualifiedWeek;
    profile.streakWeeks = dayState.streakWeeks;
    profile.longestStreakWeeks = dayState.longestStreakWeeks;
    const totalAttempts = await GameAttempt.countDocuments({ student: student._id });
    profile.badges = mergeBadges(profile.badges, earnedBadges({
        xp: profile.xp,
        streakWeeks: profile.streakWeeks,
        totalAttempts
    }));
    await profile.save();
    return { xpEarned: awarded };
};
