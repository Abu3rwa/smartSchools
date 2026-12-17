import { asyncHandler } from '../middleware/errorHandler.js';
import { curriculumMapService } from '../services/curriculum/curriculumMapService.js';
import { listCurrentUnits } from '../services/curriculumLoop/unitLookup.js';
import { unitAssessmentService } from '../services/curriculumLoop/unitAssessmentService.js';
import { unitResourceService } from '../services/curriculumLoop/unitResourceService.js';
import { gradebookAssessmentCatalog } from '../services/curriculumLoop/gradebookAssessmentCatalog.js';
import { formAssessmentCatalog } from '../services/curriculumLoop/formAssessmentCatalog.js';
import { formQuestionTagsService } from '../services/curriculumLoop/formQuestionTagsService.js';
import { assessmentStandardsService } from '../services/curriculumLoop/assessmentStandardsService.js';
import { unitResultsService } from '../services/curriculumLoop/unitResultsService.js';
import { misconceptionSummaryService } from '../services/curriculumLoop/misconceptionSummaryService.js';
import { reteachCycleService } from '../services/curriculumLoop/reteachCycleService.js';
import { supportPackService } from '../services/curriculumLoop/supportPackService.js';
import { supportRoundService } from '../services/curriculumLoop/supportRoundService.js';
import { supportPromptService } from '../services/curriculumLoop/supportPromptService.js';
import { standardPromptService } from '../services/curriculumLoop/standardPromptService.js';
import { standardHistoryService } from '../services/curriculumLoop/standardHistoryService.js';
import { standardLiveGroupService } from '../services/curriculumLoop/standardLiveGroupService.js';
import { standardLevelOverrideService } from '../services/curriculumLoop/standardLevelOverrideService.js';
import { currentUnitService } from '../services/curriculumLoop/currentUnitService.js';
import { adminSummaryService } from '../services/curriculumLoop/adminSummaryService.js';
import { lastSeenService } from '../services/curriculumLoop/lastSeenService.js';
import { standardEvidenceSetAsideService } from '../services/curriculumLoop/standardEvidenceSetAsideService.js';
import { standardQuestionFlagService } from '../services/curriculumLoop/standardQuestionFlagService.js';
import { acceptStandardAnswerService } from '../services/curriculumLoop/acceptStandardAnswerService.js';
import { teacherCheckService } from '../services/curriculumLoop/teacherCheckService.js';
import { narrativeService } from '../services/curriculumLoop/narrativeService.js';
import { sendPrintableHtml } from '../utils/printableHtml.js';

const createJsonHandler = (statusCode, action) => asyncHandler(async (req, res) => (
    res.status(statusCode).json({ success: true, data: await action({ req }) })
));

const fromService = (service, methodName) => (payload) => service[methodName](payload);

const unitScope = (req) => ({
    classId: req.query.classId,
    subjectId: req.query.subjectId,
    academicYear: req.query.academicYear
});

const narrativeScope = (req) => ({
    ...unitScope(req),
    unitKey: req.query.unitKey,
    lang: req.query.lang || 'en'
});

const assessmentLinkFields = (body = {}) => ({
    role: body.role,
    sourceType: body.sourceType,
    standardAssignmentId: body.standardAssignmentId || null,
    assessmentGroupId: body.assessmentGroupId || null,
    formAssignmentId: body.formAssignmentId || null
});

const resourceFields = (body = {}) => ({
    title: body.title,
    url: body.url,
    kind: body.kind,
    standardId: body.standardId || null
});

export const createCurriculumLoopController = ({
    mapService = curriculumMapService,
    lookupService = { listCurrentUnits },
    assessmentService = unitAssessmentService,
    resourceService = unitResourceService,
    catalogService = gradebookAssessmentCatalog,
    formCatalogService = formAssessmentCatalog,
    formTagsService = formQuestionTagsService,
    standardsService = assessmentStandardsService,
    resultsService = unitResultsService,
    misconceptionService = misconceptionSummaryService,
    reteachService = reteachCycleService,
    packService = supportPackService,
    roundService = supportRoundService,
    promptService = supportPromptService,
    standardPrompts = standardPromptService,
    historyService = standardHistoryService,
    liveGroupService = standardLiveGroupService,
    overrideService = standardLevelOverrideService,
    currentUnit = currentUnitService,
    summaryService = adminSummaryService,
    visitService = lastSeenService,
    setAsideStore = standardEvidenceSetAsideService,
    questionFlagStore = standardQuestionFlagService,
    answerOverrideService = acceptStandardAnswerService,
    teacherCheckStore = teacherCheckService,
    narrative = narrativeService
} = {}) => ({
    previewCurriculumMapCsvImportController: createJsonHandler(
        200,
        fromService(mapService, 'previewCurriculumMapCsvImport')
    ),
    applyCurriculumMapCsvImportController: createJsonHandler(
        200,
        fromService(mapService, 'applyCurriculumMapCsvImport')
    ),
    listCurriculumUnitsController: createJsonHandler(
        200,
        (payload) => lookupService.listCurrentUnits(payload)
    ),
    getUnitHubController: createJsonHandler(200, ({ req }) => assessmentService.getUnitHub({
        req,
        ...unitScope(req),
        unitKey: req.params.unitKey
    })),
    linkUnitAssessmentController: createJsonHandler(201, ({ req }) => assessmentService.linkAssessment({
        req,
        ...unitScope(req),
        unitKey: req.params.unitKey,
        ...assessmentLinkFields(req.body)
    })),
    unlinkUnitAssessmentController: createJsonHandler(200, ({ req }) => assessmentService.unlinkAssessment({
        req,
        unitKey: req.params.unitKey,
        linkId: req.params.linkId
    })),
    addUnitResourceController: createJsonHandler(201, ({ req }) => resourceService.addResource({
        req,
        ...unitScope(req),
        unitKey: req.params.unitKey,
        ...resourceFields(req.body)
    })),
    removeUnitResourceController: createJsonHandler(200, ({ req }) => resourceService.removeResource({
        req,
        classId: req.query.classId,
        subjectId: req.query.subjectId,
        unitKey: req.params.unitKey,
        resourceId: req.params.resourceId
    })),
    getUnitResultsController: createJsonHandler(200, ({ req }) => resultsService.getUnitResults({
        req,
        ...unitScope(req),
        unitKey: req.params.unitKey,
        viewSources: req.query.sources
    })),
    getClassResultsController: createJsonHandler(200, ({ req }) => resultsService.getClassResults({
        req,
        ...unitScope(req),
        viewSources: req.query.sources
    })),
    getAdminSummaryController: createJsonHandler(200, ({ req }) => summaryService.getSummary({
        req,
        academicYear: req.query.academicYear
    })),
    getMisconceptionSummaryController: createJsonHandler(200, ({ req }) => misconceptionService.getSummary({
        req,
        ...unitScope(req),
        unitKey: req.params.unitKey,
        standardId: req.params.standardId
    })),
    createReteachCycleController: createJsonHandler(201, ({ req }) => reteachService.createCycle({
        req,
        ...unitScope(req),
        unitKey: req.body.unitKey,
        standardId: req.body.standardId,
        decision: req.body.decision,
        note: req.body.note,
        followUpDate: req.body.followUpDate,
        studentIds: req.body.studentIds
    })),
    listReteachCyclesController: createJsonHandler(200, ({ req }) => reteachService.listCycles({
        req,
        ...unitScope(req),
        unitKey: req.query.unitKey,
        standardId: req.query.standardId
    })),
    getReteachCycleController: createJsonHandler(200, ({ req }) => reteachService.getCycle({
        req,
        id: req.params.id
    })),
    updateReteachCycleController: createJsonHandler(200, ({ req }) => reteachService.updateCycle({
        req,
        id: req.params.id,
        action: req.body.action,
        status: req.body.status,
        note: req.body.note,
        followUpDate: req.body.followUpDate
    })),
    getSupportPackController: createJsonHandler(200, ({ req }) => packService.getPreview({
        req,
        id: req.params.id
    })),
    createSupportPackController: createJsonHandler(200, ({ req }) => packService.createPack({
        req,
        id: req.params.id,
        body: req.body
    })),
    respondToStandardController: createJsonHandler(201, ({ req }) => roundService.respond({
        req,
        ...unitScope(req),
        unitKey: req.body.unitKey,
        standardId: req.body.standardId,
        studentIds: req.body.studentIds,
        note: req.body.note,
        followUpDate: req.body.followUpDate,
        practiceCount: req.body.practiceCount,
        recheckCount: req.body.recheckCount,
        sessionType: req.body.sessionType
    })),
    draftSupportPackController: createJsonHandler(200, ({ req }) => roundService.draft({
        req,
        id: req.params.id,
        body: req.body
    })),
    discardSupportDraftController: createJsonHandler(200, ({ req }) => packService.discardDraft({
        req,
        id: req.params.id
    })),
    addReteachCycleStudentsController: createJsonHandler(200, ({ req }) => roundService.addStudents({
        req,
        id: req.params.id,
        studentIds: req.body.studentIds
    })),
    getSupportPromptController: createJsonHandler(200, ({ req }) => promptService.getPrompt({
        req,
        id: req.params.id,
        kind: req.query.kind,
        lang: req.query.lang,
        count: req.query.count
    })),
    getStandardPromptController: createJsonHandler(200, ({ req }) => standardPrompts.getPrompt({
        req,
        ...unitScope(req),
        unitKey: req.query.unitKey,
        standardId: req.params.standardId,
        group: req.query.group,
        kind: req.query.kind,
        lang: req.query.lang
    })),
    getStandardHistoryController: createJsonHandler(200, ({ req }) => historyService.getHistory({
        req,
        ...unitScope(req),
        unitKey: req.query.unitKey,
        standardId: req.params.standardId,
        studentId: req.params.studentId
    })),
    getStandardLiveGroupMembersController: createJsonHandler(200, ({ req }) => liveGroupService.getMembers({
        req,
        ...unitScope(req),
        unitKey: req.params.unitKey,
        standardId: req.params.standardId,
        studentIds: req.body.studentIds
    })),
    setStandardLevelOverrideController: createJsonHandler(200, ({ req }) => overrideService.setOverride({
        req,
        ...unitScope(req),
        standardId: req.params.standardId,
        studentId: req.params.studentId,
        level: req.body.level,
        reason: req.body.reason
    })),
    clearStandardLevelOverrideController: createJsonHandler(200, ({ req }) => overrideService.clearOverride({
        req,
        ...unitScope(req),
        standardId: req.params.standardId,
        studentId: req.params.studentId
    })),
    listGradebookAssessmentsController: createJsonHandler(200, ({ req }) => catalogService.listAssessments({
        req,
        ...unitScope(req)
    })),
    getGradebookAssessmentTagsController: createJsonHandler(200, ({ req }) => standardsService.getTags({
        req,
        ...unitScope(req),
        assessmentGroupId: req.params.assessmentGroupId
    })),
    setGradebookAssessmentTagsController: createJsonHandler(200, ({ req }) => standardsService.setTags({
        req,
        ...unitScope(req),
        assessmentGroupId: req.params.assessmentGroupId,
        standards: req.body.standards
    })),
    getGradebookAssessmentScoresController: createJsonHandler(200, ({ req }) => standardsService.getScores({
        req,
        ...unitScope(req),
        assessmentGroupId: req.params.assessmentGroupId
    })),
    setGradebookAssessmentScoresController: createJsonHandler(200, ({ req }) => standardsService.setScores({
        req,
        ...unitScope(req),
        assessmentGroupId: req.params.assessmentGroupId,
        entries: req.body.entries
    })),
    listFormAssessmentsController: createJsonHandler(200, ({ req }) => formCatalogService.listAssessments({
        req,
        ...unitScope(req)
    })),
    getFormQuestionTagsController: createJsonHandler(200, ({ req }) => formTagsService.getTags({
        req,
        ...unitScope(req),
        assignmentId: req.params.assignmentId
    })),
    setFormQuestionTagsController: createJsonHandler(200, ({ req }) => formTagsService.setTags({
        req,
        ...unitScope(req),
        assignmentId: req.params.assignmentId,
        tags: req.body.tags
    })),
    setCurrentUnitController: createJsonHandler(200, ({ req }) => currentUnit.setCurrentUnit({
        req,
        mapId: req.params.mapId,
        unitKey: req.body.unitKey
    })),
    recordResponsesVisitController: createJsonHandler(200, ({ req }) => visitService.recordVisit({
        req,
        ...unitScope(req),
        unitKey: req.body?.unitKey || ''
    })),
    createStandardSetAsideController: createJsonHandler(201, ({ req }) => setAsideStore.createSetAside({
        req,
        ...unitScope(req),
        studentId: req.body.studentId,
        standardId: req.body.standardId,
        sourceType: req.body.sourceType,
        sourceId: req.body.sourceId,
        sourceTitle: req.body.sourceTitle,
        evidenceDate: req.body.evidenceDate,
        percent: req.body.percent,
        reason: req.body.reason
    })),
    restoreStandardSetAsideController: createJsonHandler(200, ({ req }) => setAsideStore.restoreSetAside({
        req,
        id: req.params.id
    })),
    createStandardQuestionFlagController: createJsonHandler(201, ({ req }) => questionFlagStore.createQuestionFlag({
        req,
        ...unitScope(req),
        standardId: req.body.standardId,
        questionKey: req.body.questionKey,
        questionText: req.body.questionText,
        reason: req.body.reason
    })),
    restoreStandardQuestionFlagController: createJsonHandler(200, ({ req }) => questionFlagStore.restoreQuestionFlag({
        req,
        id: req.params.id
    })),
    acceptStandardAnswerController: createJsonHandler(200, ({ req }) => answerOverrideService.acceptAnswer({
        req,
        ...unitScope(req),
        standardId: req.params.standardId,
        questionKey: req.body.questionKey,
        questionText: req.body.questionText,
        answer: req.body.answer,
        reason: req.body.reason
    })),
    saveTeacherCheckController: createJsonHandler(200, ({ req }) => teacherCheckStore.saveCheck({
        req,
        ...unitScope(req),
        studentId: req.body.studentId,
        standardId: req.body.standardId,
        score: req.body.score,
        countsYear: req.body.countsYear
    })),
    getUnitNarrativeController: createJsonHandler(200, ({ req }) => narrative.getNarrative({
        req,
        ...narrativeScope(req)
    })),
    polishUnitNarrativeController: createJsonHandler(200, ({ req }) => narrative.polishClass({
        req,
        ...narrativeScope(req)
    })),
    acceptUnitNarrativeController: createJsonHandler(200, ({ req }) => narrative.acceptClassWording({
        req,
        ...narrativeScope(req),
        template: req.body.template
    })),
    saveStudentNarrativeController: createJsonHandler(200, ({ req }) => narrative.saveStudentSummary({
        req,
        ...narrativeScope(req),
        studentId: req.params.studentId,
        nextStep: req.body.nextStep,
        phraseKey: req.body.phraseKey
    })),
    getStudentParentSheetController: asyncHandler(async (req, res) => {
        const sheet = await narrative.getParentSheet({
            req,
            ...narrativeScope(req),
            studentId: req.params.studentId
        });
        return sendPrintableHtml(res, sheet.html, {
            filename: `${sheet.studentName || 'student'}-${req.query.unitKey || 'unit'}-${sheet.lang}`
        });
    })
});

const curriculumLoopController = createCurriculumLoopController();

export const {
    previewCurriculumMapCsvImportController: previewCurriculumMapCsvImport,
    applyCurriculumMapCsvImportController: applyCurriculumMapCsvImport,
    listCurriculumUnitsController: listCurriculumUnits,
    getUnitHubController: getUnitHub,
    linkUnitAssessmentController: linkUnitAssessment,
    unlinkUnitAssessmentController: unlinkUnitAssessment,
    addUnitResourceController: addUnitResource,
    removeUnitResourceController: removeUnitResource,
    listGradebookAssessmentsController: listGradebookAssessments,
    getUnitResultsController: getUnitResults,
    getClassResultsController: getClassResults,
    getAdminSummaryController: getAdminSummary,
    getMisconceptionSummaryController: getMisconceptionSummary,
    createReteachCycleController: createReteachCycle,
    listReteachCyclesController: listReteachCycles,
    getReteachCycleController: getReteachCycle,
    updateReteachCycleController: updateReteachCycle,
    getSupportPackController: getSupportPack,
    createSupportPackController: createSupportPack,
    respondToStandardController: respondToStandard,
    draftSupportPackController: draftSupportPack,
    discardSupportDraftController: discardSupportDraft,
    addReteachCycleStudentsController: addReteachCycleStudents,
    getSupportPromptController: getSupportPrompt,
    getStandardPromptController: getStandardPrompt,
    getStandardHistoryController: getStandardHistory,
    getStandardLiveGroupMembersController: getStandardLiveGroupMembers,
    setStandardLevelOverrideController: setStandardLevelOverride,
    clearStandardLevelOverrideController: clearStandardLevelOverride,
    getGradebookAssessmentTagsController: getGradebookAssessmentTags,
    setGradebookAssessmentTagsController: setGradebookAssessmentTags,
    getGradebookAssessmentScoresController: getGradebookAssessmentScores,
    setGradebookAssessmentScoresController: setGradebookAssessmentScores,
    listFormAssessmentsController: listFormAssessments,
    getFormQuestionTagsController: getFormQuestionTags,
    setFormQuestionTagsController: setFormQuestionTags,
    setCurrentUnitController: setCurrentUnit,
    recordResponsesVisitController: recordResponsesVisit,
    createStandardSetAsideController: createStandardSetAside,
    restoreStandardSetAsideController: restoreStandardSetAside,
    createStandardQuestionFlagController: createStandardQuestionFlag,
    restoreStandardQuestionFlagController: restoreStandardQuestionFlag,
    acceptStandardAnswerController: acceptStandardAnswer,
    saveTeacherCheckController: saveTeacherCheck,
    getUnitNarrativeController: getUnitNarrative,
    polishUnitNarrativeController: polishUnitNarrative,
    acceptUnitNarrativeController: acceptUnitNarrative,
    saveStudentNarrativeController: saveStudentNarrative,
    getStudentParentSheetController: getStudentParentSheet
} = curriculumLoopController;
