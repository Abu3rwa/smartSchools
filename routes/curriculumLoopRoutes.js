import express from 'express';
import { protect, resolveDepartmentScope } from '../middleware/auth.js';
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
    getMisconceptionSummary,
    createReteachCycle,
    listReteachCycles,
    getReteachCycle,
    updateReteachCycle,
    setStandardLevelOverride,
    clearStandardLevelOverride,
    getGradebookAssessmentTags,
    setGradebookAssessmentTags,
    getGradebookAssessmentScores,
    setGradebookAssessmentScores,
    listFormAssessments,
    getFormQuestionTags,
    setFormQuestionTags
} from '../controllers/curriculumLoopController.js';
import {
    curriculumUnitsQuerySchema,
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
    reteachCyclesQuerySchema,
    reteachCycleBodySchema,
    reteachCycleIdParamSchema,
    reteachCycleUpdateBodySchema,
    standardStudentParamSchema,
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

export default router;
