import express from 'express';
import { protect, authorize, resolveDepartmentScope } from '../middleware/auth.js';
import { requireSchoolContext } from '../middleware/tenantIsolation.js';
import { requireFeature } from '../middleware/featureGate.js';
import { validateRequestSchema } from '../middleware/schemaValidator.js';
import {
    listCurriculumUnits,
    getUnitHub,
    linkUnitAssessment,
    unlinkUnitAssessment,
    addUnitResource,
    removeUnitResource,
    listGradebookAssessments,
    getUnitResults,
    getClassResults,
    getAdminSummary,
    getMisconceptionSummary,
    createReteachCycle,
    listReteachCycles,
    getReteachCycle,
    updateReteachCycle,
    getSupportPack,
    createSupportPack,
    getSupportPrompt,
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
    setCurrentUnit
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
    supportPackBodySchema,
    supportPromptQuerySchema,
    standardStudentParamSchema,
    standardHistoryQuerySchema,
    standardLiveGroupBodySchema,
    levelOverrideBodySchema
} from '../validators/curriculumLoopValidators.js';

const router = express.Router();

router.use(protect);
router.use(requireSchoolContext);
router.use(resolveDepartmentScope);

export const curriculumLoopFeatureGate = requireFeature('curriculumLoop');
router.use(curriculumLoopFeatureGate);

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

export default router;
