// Answering today's practice. The first try is the only one that counts. A
// wrong first try brings a hint, never the answer, and one more try; the
// answer itself leaves the server only when the question is over.
import GameAttempt from '../../models/GameAttempt.js';
import GameClassSetting from '../../models/GameClassSetting.js';
import GameProfile from '../../models/GameProfile.js';
import GameRewardEvent from '../../models/GameRewardEvent.js';
import GameSession from '../../models/GameSession.js';
import Class from '../../models/Class.js';
import Standard from '../../models/Standard.js';
import Subject from '../../models/Subject.js';
import { publicSessionItem, revealForItem } from '../languageGameItems.js';
import { gradeGameItem } from '../languageGameScoring.js';
import { fail } from './access.js';
import { awardPracticeAnswer } from './practiceAwards.js';
import { SKILL_WORDS, skillWordRank } from './rules.js';
import { leaderboardIsOn, loadSchoolRules } from './schoolRules.js';
import { studentSkillName } from './skillNames.js';
import { loadSkillWords, refreshStandardProgress } from './standardProgress.js';
import { classGoalFor, weekView } from './todayService.js';

const id = (value) => String(value?._id || value || '');
const isOver = (attempt) => Boolean(attempt) && (attempt.correct || typeof attempt.secondCorrect === 'boolean');

const skillNamesFor = async (session) => {
    const standards = await Standard.find({ _id: { $in: [...new Set(session.items.map((item) => id(item.standardId)))] } })
        .select('code name description').lean();
    return new Map(standards.map((standard) => [id(standard), studentSkillName(standard)]));
};

/** What one question shows now: nothing, a hint for the second try, or how it ended. */
const resultOf = (item, attempt) => {
    if (!isOver(attempt)) return { result: 'again', hint: item.hint || '' };
    const right = attempt.correct || attempt.secondCorrect === true;
    const { expected, explanation } = revealForItem(item);
    return { result: right ? 'right' : 'wrong', firstTry: attempt.correct, explanation, expected };
};

export const dailySessionView = async (session) => {
    const [attempts, names, subject] = await Promise.all([
        GameAttempt.find({ session: session._id }).lean(),
        skillNamesFor(session),
        session.subject ? Subject.findOne({ _id: session.subject }).select('name nameAr').lean() : null
    ]);
    const attemptBy = new Map(attempts.map((attempt) => [attempt.itemId, attempt]));
    return {
        _id: id(session),
        mode: 'daily',
        status: session.status,
        subject: subject ? { _id: id(subject), name: subject.name, nameAr: subject.nameAr || '' } : null,
        total: session.items.length,
        items: session.items.map((item) => {
            const view = publicSessionItem(item, id(session));
            delete view.skillId;
            return { ...view, passage: item.passage || '', skillName: names.get(id(item.standardId)) || '' };
        }),
        answered: session.items.filter((item) => attemptBy.has(item.externalId))
            .map((item) => ({ itemId: item.externalId, ...resultOf(item, attemptBy.get(item.externalId)) }))
    };
};

// Counted from the answers, so a lost connection between two saves can never
// leave a practice that cannot be finished.
const countAnswers = async (session) => {
    const attempts = await GameAttempt.find({ session: session._id }).select('correct secondCorrect').lean();
    return { over: attempts.filter(isOver).length, right: attempts.filter((attempt) => attempt.correct).length };
};

const saveCounts = async (session) => {
    const { over, right } = await countAnswers(session);
    await GameSession.updateOne({ _id: session._id }, { $set: { answeredCount: over, correctCount: right } });
    return { answered: over, total: session.items.length };
};

export const answerDailyQuestion = async ({ req, student, session, body = {} }) => {
    const itemId = String(body.itemId || '').trim();
    const submissionId = String(body.submissionId || '').trim().slice(0, 80);
    const response = String(body.response ?? '').slice(0, 2000);
    if (!submissionId) fail(400, 'NO_SUBMISSION', 'Missing submission id.');
    const item = session.items.find((entry) => entry.externalId === itemId);
    if (!item) fail(404, 'QUESTION_NOT_FOUND', 'This question is not in this practice.');
    const plainItem = typeof item.toObject === 'function' ? item.toObject() : item;
    const find = () => GameAttempt.findOne({ session: session._id, itemId }).lean();

    let attempt = await find();
    if (!attempt) {
        const { correct } = gradeGameItem(plainItem, response);
        try {
            attempt = await GameAttempt.create({
                school: req.schoolId,
                session: session._id,
                student: student._id,
                pack: item.pack || null,
                itemId,
                standardId: item.standardId,
                subject: item.subject,
                questionKey: item.questionKey,
                questionType: item.type,
                submissionId,
                response,
                correct,
                firstAttempt: true
            });
        } catch (error) {
            if (error?.code !== 11000) throw error;
            attempt = await find();
        }
    }
    if (attempt.submissionId === submissionId) {
        // Counted and paid once, also when the first request never got this far.
        await refreshStandardProgress({ schoolId: req.schoolId, studentId: student._id, standardId: item.standardId, subject: item.subject });
        await awardPracticeAnswer(req, student, session, itemId, { correct: attempt.correct });
        const progress = await saveCounts(session);
        // A retry of the first try answers as the first try did.
        const shown = attempt.correct ? attempt : { ...(attempt.toObject?.() || attempt), secondCorrect: undefined };
        return { itemId, ...resultOf(plainItem, shown), progress };
    }
    if (attempt.secondSubmissionId !== submissionId) {
        // A second press on the first try is not a second try.
        if (Number(body.tryNumber) !== 2 && !isOver(attempt)) {
            return { itemId, ...resultOf(plainItem, attempt), progress: await saveCounts(session) };
        }
        if (isOver(attempt)) fail(409, 'ALREADY_ANSWERED', 'This question was already answered.');
        const { correct } = gradeGameItem(plainItem, response);
        const saved = await GameAttempt.findOneAndUpdate(
            { _id: attempt._id, secondCorrect: { $exists: false } },
            { $set: { secondSubmissionId: submissionId, secondResponse: response, secondCorrect: correct } },
            { new: true }
        ).lean();
        attempt = saved || await find();
        if (attempt.secondSubmissionId !== submissionId) fail(409, 'ALREADY_ANSWERED', 'This question was already answered.');
    }
    return { itemId, ...resultOf(plainItem, attempt), progress: await saveCounts(session) };
};

export const finishDailyPractice = async ({ req, student, session }) => {
    const { over, right } = await countAnswers(session);
    if (session.status !== 'completed') {
        if (over < session.items.length) fail(409, 'NOT_FINISHED', 'Answer every question before you finish.');
        await saveCounts(session);
        await GameSession.updateOne(
            { _id: session._id, status: 'in_progress' },
            { $set: { status: 'completed', completedAt: new Date() }, $unset: { openKey: 1 } }
        );
    }
    const standardIds = [...new Set(session.items.map((item) => id(item.standardId)))];
    const [names, words, profile, rules, classDoc, rewards, classSetting] = await Promise.all([
        skillNamesFor(session),
        loadSkillWords({ schoolId: req.schoolId, studentId: student._id, standardIds }),
        GameProfile.findOne({ student: student._id }).lean(),
        loadSchoolRules(req.schoolId),
        session.classId ? Class.findOne({ _id: session.classId, school: req.schoolId }).select('_id createdAt').lean() : null,
        GameRewardEvent.find({ uniqueKey: { $in: session.items.map((item) => `practice:${session._id}:${item.externalId}`) } })
            .select('amount').lean(),
        session.classId ? GameClassSetting.findOne({ school: req.schoolId, class: session.classId }).lean() : null
    ]);
    const before = new Map((session.wordsAtStart || []).map((row) => [id(row.standard), row.word]));
    return {
        total: session.items.length,
        rightFirstTime: right,
        subjectId: id(session.subject),
        skills: standardIds.map((standardId) => {
            const from = before.get(standardId) || SKILL_WORDS.NOT_STARTED;
            const to = words.get(standardId)?.word || from;
            return { _id: standardId, name: names.get(standardId) || '', from, to, grew: skillWordRank(to) > skillWordRank(from), flags: skillWordRank(to) };
        }).sort((a, b) => Number(b.grew) - Number(a.grew) || b.flags - a.flags),
        // What this practice added on the race page, never a made-up number.
        points: rewards.reduce((sum, event) => sum + (Number(event.amount) || 0), 0),
        leaderboard: Boolean(classDoc) && leaderboardIsOn({ rules, classDoc, classSetting }),
        week: await weekView(profile),
        classGoal: rules.classGoal && classDoc ? await classGoalFor({ schoolId: req.schoolId, classDoc }) : null
    };
};
