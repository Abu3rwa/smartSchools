import mongoose from 'mongoose';
import Student from '../../models/Student.js';
import Class from '../../models/Class.js';
import LearningGame from '../../models/LearningGame.js';
import LearningGameAttempt from '../../models/LearningGameAttempt.js';
import { getTeacherClassIds } from '../../helpers/teacherScoping.js';
import { clampAttemptScore, sanitizeResumeState } from './htmlValidator.js';
import { findPlayableGame } from './catalogService.js';

const badRequest = (message) => Object.assign(new Error(message), { statusCode: 400 });
const notFound = (message) => Object.assign(new Error(message), { statusCode: 404 });

const normalizeCheckpoints = (raw) => {
    if (!Array.isArray(raw)) return [];
    return raw.slice(0, 100).map((item) => ({
        id: String(item?.id || '').trim().slice(0, 120),
        correct: item?.correct === true,
        tries: Number.isFinite(item?.tries) ? Math.max(0, Math.min(999, Math.round(item.tries))) : 0
    })).filter((item) => item.id);
};

const attemptPayload = (attempt) => ({
    id: String(attempt._id),
    game: String(attempt.game),
    version: attempt.version,
    startedAt: attempt.startedAt,
    lastSeenAt: attempt.lastSeenAt,
    completedAt: attempt.completedAt,
    score: attempt.score,
    maxScore: attempt.maxScore,
    percent: attempt.percent,
    checkpoints: attempt.checkpoints,
    state: attempt.state,
    resumed: attempt.resumed === true
});

const loadOwnedAttempt = async ({ schoolId, userId, attemptId }) => {
    if (!mongoose.isValidObjectId(attemptId)) throw badRequest('Invalid attempt id.');
    const attempt = await LearningGameAttempt.findOne({ _id: attemptId, school: schoolId, student: userId });
    if (!attempt) throw notFound('Attempt not found.');
    return attempt;
};

export async function startAttempt({ schoolId, userId, slug, clientAttemptId }) {
    const game = await findPlayableGame({ schoolId, slug });
    if (!game) throw notFound('This game is not available for your school.');

    if (clientAttemptId) {
        const existing = await LearningGameAttempt.findOne({
            school: schoolId,
            student: userId,
            clientAttemptId: String(clientAttemptId).slice(0, 80)
        });
        if (existing) {
            existing.resumed = true;
            return attemptPayload(existing);
        }
    }

    const unfinished = await LearningGameAttempt.findOne({
        school: schoolId,
        student: userId,
        game: game._id,
        version: game.currentVersion,
        completedAt: null
    }).sort({ lastSeenAt: -1 });
    if (unfinished) {
        unfinished.lastSeenAt = new Date();
        await unfinished.save();
        unfinished.resumed = true;
        return attemptPayload(unfinished);
    }

    const attempt = await LearningGameAttempt.create({
        school: schoolId,
        student: userId,
        game: game._id,
        version: game.currentVersion,
        clientAttemptId: clientAttemptId ? String(clientAttemptId).slice(0, 80) : undefined
    });
    return attemptPayload(attempt);
}

export async function saveAttemptProgress({ schoolId, userId, attemptId, state, checkpoints }) {
    const attempt = await loadOwnedAttempt({ schoolId, userId, attemptId });
    if (attempt.completedAt) throw badRequest('This attempt is already finished.');
    if (state !== undefined) {
        attempt.state = sanitizeResumeState(state);
    }
    if (checkpoints !== undefined) {
        attempt.checkpoints = normalizeCheckpoints(checkpoints);
    }
    attempt.lastSeenAt = new Date();
    await attempt.save();
    return attemptPayload(attempt);
}

export async function completeAttempt({ schoolId, userId, attemptId, state, checkpoints, score, maxScore }) {
    const attempt = await loadOwnedAttempt({ schoolId, userId, attemptId });
    const totals = clampAttemptScore(score, maxScore);
    attempt.score = totals.score;
    attempt.maxScore = totals.maxScore;
    attempt.percent = totals.percent;
    if (checkpoints !== undefined) attempt.checkpoints = normalizeCheckpoints(checkpoints);
    if (state !== undefined) attempt.state = sanitizeResumeState(state);
    attempt.completedAt = attempt.completedAt || new Date();
    attempt.lastSeenAt = new Date();
    await attempt.save();
    return attemptPayload(attempt);
}

export async function listMyGameProgress({ schoolId, userId }) {
    const attempts = await LearningGameAttempt.find({ school: schoolId, student: userId })
        .select('game version completedAt score maxScore percent lastSeenAt startedAt')
        .sort({ lastSeenAt: -1 })
        .lean();
    if (attempts.length === 0) return [];
    const games = await LearningGame.find({ _id: { $in: attempts.map((item) => item.game) } })
        .setOptions({ skipTenantFilter: true })
        .select('slug title')
        .lean();
    const byId = new Map(games.map((game) => [String(game._id), game]));
    const progress = new Map();
    attempts.forEach((attempt) => {
        const key = String(attempt.game);
        if (!progress.has(key)) progress.set(key, { game: key, slug: '', title: null, attempts: 0 });
        progress.get(key).attempts += 1;
        progress.get(key).slug = byId.get(key)?.slug || '';
        progress.get(key).title = byId.get(key)?.title || null;
    });
    attempts.forEach((attempt) => {
        const entry = progress.get(String(attempt.game));
        if (attempt.completedAt && (!entry.best || Number(attempt.percent) > entry.best.percent)) {
            entry.best = attempt;
        }
        if (attempt.completedAt && (!entry.lastCompleted || attempt.completedAt > entry.lastCompleted.completedAt)) {
            entry.lastCompleted = attempt;
        }
        if (!attempt.completedAt) entry.unfinished = attempt;
    });
    return Array.from(progress.values());
}

export async function teacherGameResults({ schoolId, teacherId, slug }) {
    const game = await LearningGame.findOne({ slug }).setOptions({ skipTenantFilter: true }).lean();
    if (!game) throw notFound('Game not found.');
    const classIds = teacherId
        ? await getTeacherClassIds(teacherId)
        : await Class.find({ school: schoolId }).distinct('_id');
    if (classIds.length === 0) return { game: { slug: game.slug, title: game.title }, classes: [] };

    const students = await Student.find({
        school: schoolId,
        $or: [
            { currentClass: { $in: classIds } },
            { enrolledClasses: { $in: classIds } }
        ]
    })
        .select('user firstName lastName currentClass enrolledClasses')
        .lean();
    const userIds = students.map((student) => student.user).filter(Boolean);
    if (userIds.length === 0) return { game: { slug: game.slug, title: game.title }, classes: [] };

    const attempts = await LearningGameAttempt.find({
        school: schoolId,
        game: game._id,
        student: { $in: userIds }
    })
        .sort({ lastSeenAt: -1 })
        .lean();

    const byStudent = new Map();
    attempts.forEach((attempt) => {
        const key = String(attempt.student);
        if (!byStudent.has(key)) byStudent.set(key, []);
        byStudent.get(key).push(attempt);
    });

    const classDocs = await Class.find({ _id: { $in: classIds } })
        .select('name grade')
        .lean();
    const classes = classDocs.map((klass) => {
        const classKey = String(klass._id);
        const roster = students.filter((student) => (
            String(student.currentClass) === classKey ||
            (student.enrolledClasses || []).some((id) => String(id) === classKey)
        ));
        const rows = roster.map((student) => {
            const studentAttempts = byStudent.get(String(student.user)) || [];
            const completed = studentAttempts.filter((attempt) => attempt.completedAt);
            const best = completed.reduce((top, attempt) => (
                !top || Number(attempt.percent) > Number(top.percent) ? attempt : top
            ), null);
            return {
                student: String(student.user),
                name: `${student.firstName || ''} ${student.lastName || ''}`.trim(),
                attempts: studentAttempts.length,
                completed: completed.length,
                bestPercent: best ? best.percent : null,
                bestScore: best ? best.score : null,
                bestMaxScore: best ? best.maxScore : null,
                lastPlayedAt: studentAttempts[0]?.lastSeenAt || null
            };
        });
        rows.sort((a, b) => a.name.localeCompare(b.name));
        return { id: classKey, name: klass.name, grade: klass.grade, students: rows };
    });

    return { game: { slug: game.slug, title: game.title }, classes };
}
