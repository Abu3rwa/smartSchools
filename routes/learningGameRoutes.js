import express from 'express';
import { protect, authorize } from '../middleware/auth.js';
import { requireSchoolContext } from '../middleware/tenantIsolation.js';
import {
    finishAttempt,
    getGameFile,
    getGames,
    getMyProgress,
    getTeacherResults,
    saveProgress,
    startGameAttempt
} from '../controllers/learningGameSchoolController.js';

const router = express.Router();

router.use(protect);
router.use(requireSchoolContext);

const audience = authorize('student', 'teacher', 'admin', 'super_admin');
const studentOnly = authorize('student');
const teacherOnly = authorize('teacher', 'admin', 'super_admin');

router.get('/', audience, getGames);
router.get('/mine/progress', studentOnly, getMyProgress);
router.get('/teacher/:slug/results', teacherOnly, getTeacherResults);
router.get('/:slug/file', audience, getGameFile);
router.post('/:slug/attempts', studentOnly, startGameAttempt);
router.patch('/attempts/:attemptId/progress', studentOnly, saveProgress);
router.post('/attempts/:attemptId/complete', studentOnly, finishAttempt);

export default router;
