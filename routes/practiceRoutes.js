import express from 'express';
import {
    getMyAssignments,
    generateQuestion,
    submitAnswer,
    getPracticeHistory,
    getStudentProgress,
    getAssignmentProgress,
    finalizeAssessment,
    getMyAssessmentResults,
    getMyAssessmentResultDetail,
    getAssessmentGradebook,
    getStandardAverageGradebook,
    getSBGradebook,
    getSBGradebookMatrix,
    getSBGradebookEmailPreview,
    sendSBGradebookEmail,
    updateManualScore,
    updateBulkManualScores,
    releaseAssessmentResults,
    getInAppQuizReviews,
    gradeInAppQuizReview,
    approveInAppQuizReview,
    gradeAllInAppQuizReviews,
    approveSuggestedInAppQuizReviews,
    logIntegrityEvent,
    getIntegrityByAssignment,
    getIntegrityByStudent,
    overrideAttemptGrading,
    getStudentAssessmentAttempts,
    getStudentResultReport
} from '../controllers/standardsPracticeController.js';
import { getMySkillLevels } from '../controllers/studentSkillsController.js';
import { protect, authorize } from '../middleware/auth.js';
import { requireFeature } from '../middleware/featureGate.js';
import { requireSchoolContext } from '../middleware/tenantIsolation.js';
import { validate, validationRules } from '../middleware/validator.js';
import { practiceQuestionRateLimiter } from '../middleware/rateLimiters.js';

const router = express.Router();

// All routes require authentication
router.use(protect);
router.use(requireSchoolContext);
router.use(requireFeature('standardsPractice'));

// Student routes
router.get('/my-assignments', authorize('student'), getMyAssignments);
router.get('/my-skills', authorize('student'), getMySkillLevels);
router.post('/generate', authorize('student'), practiceQuestionRateLimiter, generateQuestion);
router.post('/submit', authorize('student'), submitAnswer);
router.post('/assessment/finalize', authorize('student'), finalizeAssessment);
router.get('/assessment/my-results', authorize('student'), getMyAssessmentResults);
router.get(
    '/assessment/:assignmentId/my-results',
    authorize('student', 'parent'),
    validationRules.mongoId,
    validate,
    getMyAssessmentResultDetail
);
router.get('/history/:standardId', authorize('student'), getPracticeHistory);
router.post('/integrity-event', authorize('student'), logIntegrityEvent);

// Teacher/Admin routes - view student progress
router.get('/student/:studentId/progress', authorize('admin', 'teacher'), getStudentProgress);
router.get('/assignment/:assignmentId/progress', authorize('admin', 'teacher'), getAssignmentProgress);
router.get('/assignment/:assignmentId/gradebook', authorize('admin', 'teacher'), getAssessmentGradebook);
router.get('/assessment/:assignmentId/gradebook', authorize('admin', 'teacher'), getAssessmentGradebook);
router.get('/assessment/standard-average', authorize('admin', 'teacher'), getStandardAverageGradebook);
router.get('/sb-gradebook', authorize('admin', 'teacher', 'department_principal'), getSBGradebook);
router.get('/sb-gradebook/matrix', authorize('admin', 'teacher', 'department_principal'), getSBGradebookMatrix);
router.get('/sb-gradebook/email/preview', authorize('admin', 'teacher'), getSBGradebookEmailPreview);
router.post('/sb-gradebook/email', authorize('admin', 'teacher'), sendSBGradebookEmail);
router.put('/sb-gradebook/manual-score', authorize('admin', 'teacher'), updateManualScore);
router.put('/sb-gradebook/manual-scores/bulk', authorize('admin', 'teacher'), updateBulkManualScores);
router.put('/attempts/:attemptId/override', authorize('admin', 'teacher', 'department_principal'), overrideAttemptGrading);
router.get('/attempts/student/:studentId/assessment/:assignmentId', authorize('admin', 'teacher', 'department_principal'), getStudentAssessmentAttempts);
router.get('/attempts/student/:studentId/assignment/:assignmentId', authorize('admin', 'teacher', 'department_principal'), getStudentAssessmentAttempts);
router.get('/assessment/:assignmentId/student/:studentId/result-report', authorize('admin', 'teacher', 'department_principal'), getStudentResultReport);
router.get('/assignment/:assignmentId/student/:studentId/result-report', authorize('admin', 'teacher', 'department_principal'), getStudentResultReport);
router.post('/assessment/:assignmentId/release', authorize('admin', 'teacher'), releaseAssessmentResults);
router.get('/assessment/:assignmentId/rubric-reviews', authorize('admin', 'teacher'), getInAppQuizReviews);
router.post('/assessment/:assignmentId/rubric-grade', authorize('admin', 'teacher'), gradeInAppQuizReview);
router.post('/assessment/:assignmentId/rubric-grade-all', authorize('admin', 'teacher'), gradeAllInAppQuizReviews);
router.post('/assessment/:assignmentId/rubric-approve', authorize('admin', 'teacher'), approveInAppQuizReview);
router.post('/assessment/:assignmentId/rubric-approve-suggested', authorize('admin', 'teacher'), approveSuggestedInAppQuizReviews);
router.get('/integrity/assignment/:assignmentId', authorize('admin', 'teacher'), getIntegrityByAssignment);
router.get('/integrity/student/:studentId', authorize('admin', 'teacher'), getIntegrityByStudent);

export default router;
