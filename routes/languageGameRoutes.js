import express from 'express';
import { protect, authorize } from '../middleware/auth.js';
import { requireSchoolContext } from '../middleware/tenantIsolation.js';
import {
    archivePack,
    closeAssignment,
    commitImport,
    createAssignment,
    createPack,
    createSkill,
    deletePack,
    deleteSkill,
    getPack,
    giveReward,
    importPrompt,
    importTemplate,
    listAssignments,
    listClassRewards,
    listPacks,
    listQuestionPools,
    listSkills,
    myRewards,
    packReport,
    previewImport,
    previewPoolImport,
    publishPack,
    updatePack,
    updateSkill
} from '../controllers/languageGameTeacherController.js';
import {
    answerSession,
    completeSession,
    getHome,
    getProgress,
    getSession,
    getToday,
    myClasses,
    startSession,
    startToday
} from '../controllers/languageGameStudentController.js';
import { getLeaderboard, getMyRace, setClassLeaderboard } from '../controllers/languageGameLeaderboardController.js';
import { getSchoolOverview, patchSchoolRules } from '../controllers/skillpathSchoolController.js';
import {
    acceptDraftSuggestions,
    createDraft,
    createDraftFromFinishedWork,
    deleteDraft,
    deletePublishedQuestion,
    finishedWork,
    getDraft,
    publishDraftQuestions,
    publishedQuestions,
    teachHome,
    teachingClasses,
    teachPrompt,
    teachTemplate,
    updateDraftRow,
    updatePublishedQuestion
} from '../controllers/skillpathTeacherController.js';

const router = express.Router();

router.use(protect);
router.use(requireSchoolContext);

const staff = authorize('teacher', 'admin', 'super_admin');

// The one-step teacher pages: drop a file, check, publish.
router.get('/teach/classes', staff, teachingClasses);
router.get('/teach/home', staff, teachHome);
router.get('/teach/prompt', staff, teachPrompt);
router.get('/teach/template', staff, teachTemplate);
router.post('/teach/drafts', staff, createDraft);
router.get('/teach/finished-work', staff, finishedWork);
router.post('/teach/finished-work', staff, createDraftFromFinishedWork);
router.get('/teach/drafts/:id', staff, getDraft);
router.delete('/teach/drafts/:id', staff, deleteDraft);
router.patch('/teach/drafts/:id/rows/:rowId', staff, updateDraftRow);
router.post('/teach/drafts/:id/accept-suggestions', staff, acceptDraftSuggestions);
router.post('/teach/drafts/:id/publish', staff, publishDraftQuestions);
router.get('/teach/questions', staff, publishedQuestions);
router.patch('/teach/questions/:packId/:itemId', staff, updatePublishedQuestion);
router.delete('/teach/questions/:packId/:itemId', staff, deletePublishedQuestion);

// The whole school: classes and rules.
const schoolAdmin = authorize('admin', 'super_admin');
router.get('/school/overview', schoolAdmin, getSchoolOverview);
router.patch('/school/rules', schoolAdmin, patchSchoolRules);

// Skills, packs, imports and assignments made before the one-step pages. The
// app no longer calls these; they stay for browsers that still hold the old app.
router.get('/skills', staff, listSkills);
router.post('/skills', staff, createSkill);
router.patch('/skills/:id', staff, updateSkill);
router.delete('/skills/:id', staff, deleteSkill);

router.get('/packs', staff, listPacks);
router.post('/packs', staff, createPack);
router.get('/packs/:id', staff, getPack);
router.patch('/packs/:id', staff, updatePack);
router.post('/packs/:id/publish', staff, publishPack);
router.post('/packs/:id/archive', staff, archivePack);
router.delete('/packs/:id', staff, deletePack);
router.get('/packs/:id/report', staff, packReport);

router.get('/import/templates/:type', staff, importTemplate);
router.get('/import/prompt/:type', staff, importPrompt);
router.post('/import/preview', staff, previewImport);
router.post('/import/commit', staff, commitImport);
router.get('/question-pools', staff, listQuestionPools);
router.post('/import/pool-preview', staff, previewPoolImport);

// Teacher reward notes (no XP; recognition only)
router.post('/classes/:classId/rewards', staff, giveReward);
router.get('/classes/:classId/rewards', staff, listClassRewards);
router.get('/rewards/mine', authorize('student'), myRewards);

router.get('/assignments', staff, listAssignments);
router.post('/assignments', staff, createAssignment);
router.post('/assignments/:id/close', staff, closeAssignment);

// Student practice
router.get('/student/today', authorize('student'), getToday);
router.post('/student/today', authorize('student'), startToday);
router.get('/student/home', authorize('student'), getHome);
router.get('/student/classes', authorize('student'), myClasses);
router.post('/student/sessions', authorize('student'), startSession);
router.get('/student/sessions/:id', authorize('student'), getSession);
router.post('/student/sessions/:id/answer', authorize('student'), answerSession);
router.post('/student/sessions/:id/complete', authorize('student'), completeSession);
router.get('/student/progress', authorize('student'), getProgress);

// Leaderboards. A student's page finds the class from the login; the shared
// route is the teachers' and admins' board, and also serves browsers that still
// hold the old student page.
router.get('/student/leaderboard', authorize('student'), getMyRace);
router.get('/leaderboard', authorize('student', 'teacher', 'admin', 'super_admin'), getLeaderboard);
router.put('/classes/:classId/leaderboard-setting', staff, setClassLeaderboard);

export default router;
