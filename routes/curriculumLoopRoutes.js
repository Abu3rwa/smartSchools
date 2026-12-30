import express from 'express';
import { protect, authorize, resolveDepartmentScope } from '../middleware/auth.js';
import { requireSchoolContext } from '../middleware/tenantIsolation.js';
import { requireFeature } from '../middleware/featureGate.js';
import { validateRequestSchema } from '../middleware/schemaValidator.js';
import { aiFeatureRateLimiter } from '../middleware/rateLimiters.js';
import {
    listCurriculumUnits,
    getUnitHub,
    linkUnitAssessment,
    unlinkUnitAssessment,
    addUnitResource,
    removeUnitResource,
    listGradebookAssessments,
    getUnitResults,
    openUnitWorkspace,
    getClassResults,
    getAdminSummary,
    getTeacherSummary,
    getTeacherClassLevels,
    getSupportWork,
    sendStudentMessages,
    getMisconceptionSummary,
    createReteachCycle,
    listReteachCycles,
    getReteachCycle,
    updateReteachCycle,
    getRespondPreview,
    getMistakes,
    writeQuestions,
    writeTeaching,
    assessStudents,
    saveSupportLesson,
    sendPractice,
    recordInPerson,
    sendReportQuiz,
    addQuickCheck,
    withdrawPractice,
    addRoundStudents,
    getSupportPack,
    createSupportPack,
    getSupportPrompt,
    getStandardPrompt,
    getStandardHistory,
    getStandardLiveGroupMembers,
    setStandardLevelOverride,
    clearStandardLevelOverride,
    getGradebookAssessmentTags,
    setGradebookAssessmentTags,
    getGradebookAssessmentScores,
    setGradebookAssessmentScores,
    listFormAssessments,
    getFormQuestionTags,
    setFormQuestionTags,
    setCurrentUnit,
    recordResponsesVisit,
    createStandardSetAside,
    restoreStandardSetAside,
    createStandardQuestionFlag,
    restoreStandardQuestionFlag,
    acceptStandardAnswer,
    saveTeacherCheck,
    getUnitNarrative,
    polishUnitNarrative,
    acceptUnitNarrative,
    saveStudentNarrative,
    getStudentParentSheet
} from '../controllers/curriculumLoopController.js';
import {
    curriculumUnitsQuerySchema,
    adminSummaryQuerySchema,
    unitKeyParamSchema,
    unitStandardParamSchema,
    unitAssessmentLinkBodySchema,
    unitAssessmentUnlinkParamSchema,
    unitResourceBodySchema,
    unitResourceParamSchema,
    assessmentGroupParamsSchema,
    assessmentTagsBodySchema,
    assessmentScoresBodySchema,
    formAssessmentParamsSchema,
    formQuestionTagsBodySchema,
    curriculumMapIdParamSchema,
    currentUnitBodySchema,
    reteachCyclesQuerySchema,
    reteachCycleBodySchema,
    reteachCycleIdParamSchema,
    reteachCycleUpdateBodySchema,
    respondAssessBodySchema,
    respondBodySchema,
    respondCheckBodySchema,
    respondInPersonBodySchema,
    reportQuizBodySchema,
    respondLessonBodySchema,
    respondPreviewQuerySchema,
    respondQuestionsBodySchema,
    respondScopeSchema,
    respondTeachingBodySchema,
    roundStudentsBodySchema,
    withdrawBodySchema,
    supportPackBodySchema,
    supportPromptQuerySchema,
    standardPromptQuerySchema,
    standardIdParamSchema,
    standardStudentParamSchema,
    standardHistoryQuerySchema,
    standardLiveGroupBodySchema,
    levelOverrideBodySchema,
    responsesVisitBodySchema,
    setAsideBodySchema,
    setAsideIdParamSchema,
    questionFlagBodySchema,
    questionFlagIdParamSchema,
    standardAnswerOverrideParamSchema,
    acceptStandardAnswerBodySchema,
    teacherCheckBodySchema,
    narrativeQuerySchema,
    narrativeStudentParamSchema,
    narrativeAcceptBodySchema,
    narrativeStudentBodySchema,
    teacherSummaryQuerySchema,
    teacherClassLevelsQuerySchema,
    studentMessagesBodySchema
} from '../validators/curriculumLoopValidators.js';
import { clearTeacherSummaryAfterWrite } from '../services/curriculumLoop/teacherSummaryCache.js';

const router = express.Router();

router.use(protect);
router.use(requireSchoolContext);
router.use(resolveDepartmentScope);

export const curriculumLoopFeatureGate = requireFeature('curriculumLoop');
router.use(curriculumLoopFeatureGate);
router.use(clearTeacherSummaryAfterWrite);

router.get(
    '/units',
    validateRequestSchema({ querySchema: curriculumUnitsQuerySchema }),
    listCurriculumUnits
);

router.get(
    '/units/:unitKey/hub',
    validateRequestSchema({ paramsSchema: unitKeyParamSchema, querySchema: curriculumUnitsQuerySchema }),
    getUnitHub
);

router.get(
    '/units/:unitKey/results',
    validateRequestSchema({ paramsSchema: unitKeyParamSchema, querySchema: curriculumUnitsQuerySchema }),
    getUnitResults
);

// The unit list and one unit's results together, for opening Academic Excellence.
router.get(
    '/workspace',
    validateRequestSchema({ querySchema: curriculumUnitsQuerySchema }),
    openUnitWorkspace
);

// "All standards" view (Q2): the same evidence engine without a unit filter.
router.get(
    '/class-results',
    validateRequestSchema({ querySchema: curriculumUnitsQuerySchema }),
    getClassResults
);

// Full answer history for one student × standard, in a unit or across the year.
router.get(
    '/students/:studentId/standards/:standardId/history',
    validateRequestSchema({
        paramsSchema: standardStudentParamSchema,
        querySchema: standardHistoryQuerySchema
    }),
    getStandardHistory
);

// Maps the picked students to their app accounts so a Live Lesson group can be
// made through the existing /api/live/groups route. Students without accounts
// are reported back, never dropped.
router.post(
    '/units/:unitKey/standards/:standardId/live-group-members',
    validateRequestSchema({
        paramsSchema: unitStandardParamSchema,
        querySchema: curriculumUnitsQuerySchema,
        bodySchema: standardLiveGroupBodySchema
    }),
    getStandardLiveGroupMembers
);

// School-wide standards summary for admins and department principals.
router.get(
    '/admin-summary',
    authorize('admin', 'department_principal'),
    validateRequestSchema({ querySchema: adminSummaryQuerySchema }),
    getAdminSummary
);

// Every class the signed-in teacher has this year, for the teacher dashboard.
router.get(
    '/teacher-summary',
    authorize('teacher'),
    validateRequestSchema({ querySchema: teacherSummaryQuerySchema }),
    getTeacherSummary
);

// Report levels on all standards, for the "Class level" card of that dashboard.
router.get(
    '/teacher-class-levels',
    authorize('teacher'),
    validateRequestSchema({ querySchema: teacherClassLevelsQuerySchema }),
    getTeacherClassLevels
);

// Practice and quick checks this teacher sent, for the Assignments page.
router.get(
    '/support-work',
    authorize('teacher'),
    validateRequestSchema({ querySchema: adminSummaryQuerySchema }),
    getSupportWork
);

router.post(
    '/units/:unitKey/standards/:standardId/misconceptions',
    validateRequestSchema({
        paramsSchema: unitStandardParamSchema,
        querySchema: curriculumUnitsQuerySchema
    }),
    getMisconceptionSummary
);

router.post(
    '/units/:unitKey/assessments',
    validateRequestSchema({
        paramsSchema: unitKeyParamSchema,
        querySchema: curriculumUnitsQuerySchema,
        bodySchema: unitAssessmentLinkBodySchema
    }),
    linkUnitAssessment
);

router.delete(
    '/units/:unitKey/assessments/:linkId',
    validateRequestSchema({ paramsSchema: unitAssessmentUnlinkParamSchema }),
    unlinkUnitAssessment
);

router.post(
    '/units/:unitKey/resources',
    validateRequestSchema({
        paramsSchema: unitKeyParamSchema,
        querySchema: curriculumUnitsQuerySchema,
        bodySchema: unitResourceBodySchema
    }),
    addUnitResource
);

router.delete(
    '/units/:unitKey/resources/:resourceId',
    validateRequestSchema({ paramsSchema: unitResourceParamSchema }),
    removeUnitResource
);

router.post(
    '/reteach-cycles',
    validateRequestSchema({
        querySchema: curriculumUnitsQuerySchema,
        bodySchema: reteachCycleBodySchema
    }),
    createReteachCycle
);

router.get(
    '/reteach-cycles',
    validateRequestSchema({ querySchema: reteachCyclesQuerySchema }),
    listReteachCycles
);

router.get(
    '/reteach-cycles/:id',
    validateRequestSchema({ paramsSchema: reteachCycleIdParamSchema }),
    getReteachCycle
);

router.patch(
    '/reteach-cycles/:id',
    validateRequestSchema({
        paramsSchema: reteachCycleIdParamSchema,
        bodySchema: reteachCycleUpdateBodySchema
    }),
    updateReteachCycle
);

router.get(
    '/respond/preview',
    validateRequestSchema({ querySchema: respondPreviewQuerySchema }),
    getRespondPreview
);

router.get(
    '/respond/mistakes',
    validateRequestSchema({ querySchema: respondPreviewQuerySchema }),
    getMistakes
);

router.post(
    '/respond/questions',
    aiFeatureRateLimiter,
    validateRequestSchema({ querySchema: respondScopeSchema, bodySchema: respondQuestionsBodySchema }),
    writeQuestions
);

router.post(
    '/respond',
    validateRequestSchema({ querySchema: respondScopeSchema, bodySchema: respondBodySchema }),
    sendPractice
);

router.post(
    '/respond/teaching',
    aiFeatureRateLimiter,
    validateRequestSchema({ querySchema: respondScopeSchema, bodySchema: respondTeachingBodySchema }),
    writeTeaching
);

router.post(
    '/respond/assess',
    validateRequestSchema({ querySchema: respondScopeSchema, bodySchema: respondAssessBodySchema }),
    assessStudents
);

router.post(
    '/respond/live-lesson',
    validateRequestSchema({ querySchema: respondScopeSchema, bodySchema: respondLessonBodySchema }),
    saveSupportLesson
);

router.post(
    '/respond/in-person',
    validateRequestSchema({ querySchema: respondScopeSchema, bodySchema: respondInPersonBodySchema }),
    recordInPerson
);

router.post(
    '/reteach-cycles/:id/report-quiz',
    validateRequestSchema({ paramsSchema: reteachCycleIdParamSchema, bodySchema: reportQuizBodySchema }),
    sendReportQuiz
);

router.post(
    '/reteach-cycles/:id/quick-check',
    validateRequestSchema({ paramsSchema: reteachCycleIdParamSchema, bodySchema: respondCheckBodySchema }),
    addQuickCheck
);

router.post(
    '/reteach-cycles/:id/withdraw',
    validateRequestSchema({ paramsSchema: reteachCycleIdParamSchema, bodySchema: withdrawBodySchema }),
    withdrawPractice
);

router.post(
    '/reteach-cycles/:id/students',
    validateRequestSchema({ paramsSchema: reteachCycleIdParamSchema, bodySchema: roundStudentsBodySchema }),
    addRoundStudents
);

router.post(
    '/reteach-cycles/:id/student-messages',
    validateRequestSchema({
        paramsSchema: reteachCycleIdParamSchema,
        bodySchema: studentMessagesBodySchema
    }),
    sendStudentMessages
);

router.get(
    '/reteach-cycles/:id/support-pack',
    validateRequestSchema({ paramsSchema: reteachCycleIdParamSchema }),
    getSupportPack
);

router.post(
    '/reteach-cycles/:id/support-pack',
    validateRequestSchema({
        paramsSchema: reteachCycleIdParamSchema,
        bodySchema: supportPackBodySchema
    }),
    createSupportPack
);

router.get(
    '/reteach-cycles/:id/support-prompt',
    validateRequestSchema({
        paramsSchema: reteachCycleIdParamSchema,
        querySchema: supportPromptQuerySchema
    }),
    getSupportPrompt
);

// Copy prompt for one standard's Not yet or Approaching group (no round needed).
router.get(
    '/standards/:standardId/support-prompt',
    validateRequestSchema({
        paramsSchema: standardIdParamSchema,
        querySchema: standardPromptQuerySchema
    }),
    getStandardPrompt
);

router.put(
    '/standards/:standardId/students/:studentId/level-override',
    validateRequestSchema({
        paramsSchema: standardStudentParamSchema,
        querySchema: curriculumUnitsQuerySchema,
        bodySchema: levelOverrideBodySchema
    }),
    setStandardLevelOverride
);

router.delete(
    '/standards/:standardId/students/:studentId/level-override',
    validateRequestSchema({
        paramsSchema: standardStudentParamSchema,
        querySchema: curriculumUnitsQuerySchema
    }),
    clearStandardLevelOverride
);

router.get(
    '/gradebook-assessments',
    validateRequestSchema({ querySchema: curriculumUnitsQuerySchema }),
    listGradebookAssessments
);

router.get(
    '/gradebook-assessments/:assessmentGroupId/standards',
    validateRequestSchema({ paramsSchema: assessmentGroupParamsSchema, querySchema: curriculumUnitsQuerySchema }),
    getGradebookAssessmentTags
);

router.put(
    '/gradebook-assessments/:assessmentGroupId/standards',
    validateRequestSchema({
        paramsSchema: assessmentGroupParamsSchema,
        querySchema: curriculumUnitsQuerySchema,
        bodySchema: assessmentTagsBodySchema
    }),
    setGradebookAssessmentTags
);

router.get(
    '/gradebook-assessments/:assessmentGroupId/scores',
    validateRequestSchema({ paramsSchema: assessmentGroupParamsSchema, querySchema: curriculumUnitsQuerySchema }),
    getGradebookAssessmentScores
);

router.put(
    '/gradebook-assessments/:assessmentGroupId/scores',
    validateRequestSchema({
        paramsSchema: assessmentGroupParamsSchema,
        querySchema: curriculumUnitsQuerySchema,
        bodySchema: assessmentScoresBodySchema
    }),
    setGradebookAssessmentScores
);

router.get(
    '/form-assessments',
    validateRequestSchema({ querySchema: curriculumUnitsQuerySchema }),
    listFormAssessments
);

router.get(
    '/form-assessments/:assignmentId/standards',
    validateRequestSchema({ paramsSchema: formAssessmentParamsSchema, querySchema: curriculumUnitsQuerySchema }),
    getFormQuestionTags
);

router.put(
    '/form-assessments/:assignmentId/standards',
    validateRequestSchema({
        paramsSchema: formAssessmentParamsSchema,
        querySchema: curriculumUnitsQuerySchema,
        bodySchema: formQuestionTagsBodySchema
    }),
    setFormQuestionTags
);

router.put(
    '/maps/:mapId/current-unit',
    validateRequestSchema({
        paramsSchema: curriculumMapIdParamSchema,
        bodySchema: currentUnitBodySchema
    }),
    setCurrentUnit
);

// Records that the teacher opened the Responses workspace for this unit and
// returns the previous visit so the screen can compare honestly.
router.post(
    '/visits',
    validateRequestSchema({
        querySchema: curriculumUnitsQuerySchema,
        bodySchema: responsesVisitBodySchema
    }),
    recordResponsesVisit
);

// One answer set taken out of a student's evidence, with a required reason.
router.post(
    '/set-asides',
    validateRequestSchema({
        querySchema: curriculumUnitsQuerySchema,
        bodySchema: setAsideBodySchema
    }),
    createStandardSetAside
);

router.delete(
    '/set-asides/:id',
    validateRequestSchema({ paramsSchema: setAsideIdParamSchema }),
    restoreStandardSetAside
);

// One question flagged as unclear or misleading so it leaves the mastery score.
router.post(
    '/question-flags',
    validateRequestSchema({
        querySchema: curriculumUnitsQuerySchema,
        bodySchema: questionFlagBodySchema
    }),
    createStandardQuestionFlag
);

router.delete(
    '/question-flags/:id',
    validateRequestSchema({ paramsSchema: questionFlagIdParamSchema }),
    restoreStandardQuestionFlag
);

// Accepts one answer from an item breakdown as correct for every student who gave it.
router.post(
    '/standards/:standardId/accept-answer',
    validateRequestSchema({
        paramsSchema: standardAnswerOverrideParamSchema,
        querySchema: curriculumUnitsQuerySchema,
        bodySchema: acceptStandardAnswerBodySchema
    }),
    acceptStandardAnswer
);

// The teacher's own 0–4 judgement for one student × standard.
router.put(
    '/teacher-checks',
    validateRequestSchema({
        querySchema: curriculumUnitsQuerySchema,
        bodySchema: teacherCheckBodySchema
    }),
    saveTeacherCheck
);

// D1/D2: engine-numbered class and student summaries, with an optional
// number-locked AI polish the teacher must accept.
router.get(
    '/narrative',
    validateRequestSchema({ querySchema: narrativeQuerySchema }),
    getUnitNarrative
);

router.post(
    '/narrative/polish',
    validateRequestSchema({ querySchema: narrativeQuerySchema }),
    polishUnitNarrative
);

router.post(
    '/narrative/accept',
    validateRequestSchema({
        querySchema: narrativeQuerySchema,
        bodySchema: narrativeAcceptBodySchema
    }),
    acceptUnitNarrative
);

router.put(
    '/narrative/students/:studentId',
    validateRequestSchema({
        querySchema: narrativeQuerySchema,
        paramsSchema: narrativeStudentParamSchema,
        bodySchema: narrativeStudentBodySchema
    }),
    saveStudentNarrative
);

// D3: the printable A4 parent meeting sheet for one student.
router.get(
    '/narrative/students/:studentId/sheet',
    validateRequestSchema({
        querySchema: narrativeQuerySchema,
        paramsSchema: narrativeStudentParamSchema
    }),
    getStudentParentSheet
);

export default router;
