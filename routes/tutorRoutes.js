import express from 'express';
import multer from 'multer';
import { protect, authorize } from '../middleware/auth.js';
import { requireSchoolContext } from '../middleware/tenantIsolation.js';
import { requireFeature } from '../middleware/featureGate.js';
import { tutorRateLimiter, voiceClipRateLimiter } from '../middleware/rateLimiters.js';
import {
    adminLessons,
    adminOverview,
    adminStandards,
    adminStudents,
    adminSubjects,
    answerPractice,
    askTutor,
    createPractice,
    distributeCredits,
    endVoiceSession,
    getPractice,
    getHomeworkSession,
    getVoiceSession,
    giveCredits,
    giveVoiceCredit,
    homeworkHome,
    homeworkLessons,
    homeworkStaffList,
    homeworkStaffSession,
    homeworkTurn,
    importLessons,
    myTutorHistory,
    myTutorHome,
    myVoiceHome,
    pauseStudent,
    removeLesson,
    setStudentLevel,
    startHomework,
    startHomeworkLesson,
    startVoiceSession,
    studentCreditHistory,
    takeBackCredits,
    teacherConversation,
    teacherConversations,
    updateClassAccess,
    updateHomeworkExplainBlock,
    updateSettings,
    voiceClip,
    voiceTranscribe,
    voiceTurn
} from '../controllers/tutorController.js';

const router = express.Router();

router.use(protect);
router.use(requireSchoolContext);
router.use(requireFeature('studentAiTutor'));

const staff = authorize('teacher', 'admin', 'super_admin');
const admin = authorize('admin', 'super_admin');

/* Admin: the controls, matched before any /:id route */
router.get('/admin/overview', admin, adminOverview);
router.patch('/admin/settings', admin, updateSettings);
router.put('/admin/classes/:classId', admin, updateClassAccess);
router.get('/admin/students', admin, adminStudents);
router.post('/admin/credits/distribute', admin, distributeCredits);
router.post('/admin/credits/give', admin, giveCredits);
router.post('/admin/credits/voice', admin, giveVoiceCredit);
router.post('/admin/credits/take-back', admin, takeBackCredits);
router.get('/admin/students/:studentId/credit-history', admin, studentCreditHistory);
router.put('/admin/students/:studentId/pause', admin, pauseStudent);
router.put('/admin/students/:studentId/level', admin, setStudentLevel);
router.get('/admin/subjects', admin, adminSubjects);
router.get('/admin/standards', admin, adminStandards);
router.get('/admin/lessons', admin, adminLessons);
router.post('/admin/lessons/import', admin, importLessons);
router.delete('/admin/lessons/:lessonId', admin, removeLesson);

/* Teacher, and admins who also teach */
router.get('/conversations', staff, teacherConversations);
router.get('/conversations/:conversationId', staff, teacherConversation);

/* Student */
// One recording per turn, kept in memory and discarded after transcription.
const voiceUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 8 * 1024 * 1024, files: 1 },
    fileFilter: (_req, file, done) => done(null, /^audio\//i.test(file.mimetype))
});

router.get('/me', authorize('student'), myTutorHome);
router.get('/history', authorize('student'), myTutorHistory);
router.post('/ask', authorize('student'), tutorRateLimiter, askTutor);
router.post('/practice', authorize('student'), tutorRateLimiter, createPractice);
router.get('/practice/:practiceId', authorize('student'), getPractice);
router.post('/practice/:practiceId/submit', authorize('student'), answerPractice);

/* Homework helper: one photo per session, then one help turn at a time. */
const homeworkUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 6 * 1024 * 1024, files: 1 },
    fileFilter: (_req, file, done) => done(null, /^image\/(jpeg|png|webp)$/i.test(file.mimetype))
});

const homeworkImage = (req, res, next) => {
    homeworkUpload.single('image')(req, res, (error) => {
        if (!error) return next();
        if (['LIMIT_FILE_SIZE', 'LIMIT_FILE_COUNT', 'LIMIT_UNEXPECTED_FILE'].includes(error.code)) {
            return next(Object.assign(new Error('Use a JPG, PNG or WebP photo under 6 MB.'), {
                statusCode: 400,
                code: 'HOMEWORK_BAD_IMAGE',
                reason: 'too_large'
            }));
        }
        return next(error);
    });
};

router.get('/homework', authorize('student'), homeworkHome);
// A lesson the student may replay becomes a review source (S4). Text only, no upload.
router.get('/homework/lessons', authorize('student'), homeworkLessons);
router.post('/homework/lessons/:lessonId/start', authorize('student'), tutorRateLimiter, startHomeworkLesson);
router.post('/homework/sessions', authorize('student'), tutorRateLimiter, homeworkImage, startHomework);
router.get('/homework/sessions/:sessionId', authorize('student'), getHomeworkSession);
router.post('/homework/sessions/:sessionId/turn', authorize('student'), tutorRateLimiter, homeworkTurn);
// Teachers and admins pause step-by-step answers for a class during exams (§13.5).
router.put('/homework/classes/:classId/explain-block', staff, updateHomeworkExplainBlock);
// Read-only staff view: the same class scoping as the tutor conversations tab.
router.get('/homework/staff', staff, homeworkStaffList);
router.get('/homework/staff/:sessionId', staff, homeworkStaffSession);

/* Premium voice tutor */
router.get('/voice', authorize('student'), myVoiceHome);
router.post('/voice/sessions', authorize('student'), tutorRateLimiter, startVoiceSession);
router.get('/voice/sessions/:sessionId', authorize('student'), getVoiceSession);
router.post('/voice/sessions/:sessionId/turn', authorize('student'), tutorRateLimiter, voiceUpload.single('audio'), voiceTurn);
// A source session hears before it judges: transcribe only, so the child can fix the words.
router.post('/voice/sessions/:sessionId/transcribe', authorize('student'), tutorRateLimiter, voiceUpload.single('audio'), voiceTranscribe);
router.get('/voice/sessions/:sessionId/turns/:turnId/clips/:clipIndex', authorize('student'), voiceClipRateLimiter, voiceClip);
router.post('/voice/sessions/:sessionId/end', authorize('student'), endVoiceSession);

export default router;
