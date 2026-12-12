import {
    findPlayableGame,
    getSchoolGameFile,
    listSchoolGames,
    studentGradeForUser
} from '../services/learningGames/catalogService.js';
import { gameVisibleToGrade } from '../services/learningGames/accessService.js';
import {
    completeAttempt,
    listMyGameProgress,
    saveAttemptProgress,
    startAttempt,
    teacherGameResults
} from '../services/learningGames/attemptService.js';
import { resolveTeacherProfile } from '../helpers/teacherScoping.js';
import logger from '../utils/logger.js';

const sendError = (res, error) => {
    const status = error.statusCode || 500;
    if (status >= 500) logger.error('[learning-games]', error);
    res.status(status).json({ success: false, message: error.message || 'Something went wrong.' });
};

export async function getGames(req, res) {
    try {
        const result = await listSchoolGames({
            schoolId: req.schoolId,
            userId: req.user._id,
            role: req.user.role
        });
        if (!result.access?.enabled) {
            return res.status(403).json({ success: false, code: 'GAMES_DISABLED', message: 'Games are not enabled for this school.' });
        }
        res.json({ success: true, games: result.games, access: result.access });
    } catch (error) {
        sendError(res, error);
    }
}

export async function getGameFile(req, res) {
    try {
        const game = await findPlayableGame({ schoolId: req.schoolId, slug: req.params.slug });
        if (!game) return res.status(404).json({ success: false, message: 'Game not found.' });
        if (req.user.role === 'student') {
            const grade = await studentGradeForUser(req.schoolId, req.user._id);
            if (!gameVisibleToGrade(game, grade)) {
                return res.status(404).json({ success: false, message: 'Game not found.' });
            }
        }
        const file = await getSchoolGameFile({ schoolId: req.schoolId, slug: req.params.slug });
        if (!file) return res.status(404).json({ success: false, message: 'Game file not found.' });
        res.json({ success: true, file });
    } catch (error) {
        sendError(res, error);
    }
}

export async function startGameAttempt(req, res) {
    try {
        const attempt = await startAttempt({
            schoolId: req.schoolId,
            userId: req.user._id,
            slug: req.params.slug,
            clientAttemptId: req.body?.clientAttemptId
        });
        res.status(201).json({ success: true, attempt });
    } catch (error) {
        sendError(res, error);
    }
}

export async function saveProgress(req, res) {
    try {
        const attempt = await saveAttemptProgress({
            schoolId: req.schoolId,
            userId: req.user._id,
            attemptId: req.params.attemptId,
            state: req.body?.state,
            checkpoints: req.body?.checkpoints
        });
        res.json({ success: true, attempt });
    } catch (error) {
        sendError(res, error);
    }
}

export async function finishAttempt(req, res) {
    try {
        const attempt = await completeAttempt({
            schoolId: req.schoolId,
            userId: req.user._id,
            attemptId: req.params.attemptId,
            state: req.body?.state,
            checkpoints: req.body?.checkpoints,
            score: req.body?.score,
            maxScore: req.body?.maxScore
        });
        res.json({ success: true, attempt });
    } catch (error) {
        sendError(res, error);
    }
}

export async function getMyProgress(req, res) {
    try {
        const progress = await listMyGameProgress({ schoolId: req.schoolId, userId: req.user._id });
        res.json({ success: true, progress });
    } catch (error) {
        sendError(res, error);
    }
}

export async function getTeacherResults(req, res) {
    try {
        const teacher = await resolveTeacherProfile(req);
        const isAdminViewer = req.user.role === 'admin' || req.user.role === 'super_admin';
        if (!teacher && !isAdminViewer) {
            return res.status(403).json({ success: false, message: 'Teacher profile required.' });
        }
        const results = await teacherGameResults({
            schoolId: req.schoolId,
            teacherId: teacher?._id || null,
            slug: req.params.slug
        });
        res.json({ success: true, ...results });
    } catch (error) {
        sendError(res, error);
    }
}
