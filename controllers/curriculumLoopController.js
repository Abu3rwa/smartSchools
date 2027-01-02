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
import { loadResultsWithRounds } from '../services/curriculumLoop/resultsWithRounds.js';
import { unitWorkspaceService } from '../services/curriculumLoop/unitWorkspaceService.js';
import { reteachCycleService } from '../services/curriculumLoop/reteachCycleService.js';
import { respondService } from '../services/curriculumLoop/respondService.js';
import { mistakeQuestionService } from '../services/curriculumLoop/mistakeQuestionService.js';
import { supportPackService } from '../services/curriculumLoop/supportPackService.js';
import { supportPromptService } from '../services/curriculumLoop/supportPromptService.js';
import { standardPromptService } from '../services/curriculumLoop/standardPromptService.js';
import { standardHistoryService } from '../services/curriculumLoop/standardHistoryService.js';
import { standardLiveGroupService } from '../services/curriculumLoop/standardLiveGroupService.js';
import { standardLevelOverrideService } from '../services/curriculumLoop/standardLevelOverrideService.js';
import { currentUnitService } from '../services/curriculumLoop/currentUnitService.js';
import { adminSummaryService } from '../services/curriculumLoop/adminSummaryService.js';
import { teacherSummaryService } from '../services/curriculumLoop/teacherSummaryService.js';
import { supportWorkService } from '../services/curriculumLoop/supportWorkService.js';
import { studentMessageService } from '../services/curriculumLoop/studentMessageService.js';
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

const resultsScope = (req) => ({
    req,
    ...unitScope(req),
    viewSources: req.query.sources,
    viewPeriod: req.query.period
});

// The grid still opens when its rounds cannot be read; the page then asks for them itself.
const resultsAndRounds = async ({ resultsService, reteachService, scope }) => {
    const listCycles = (options) => reteachService.listCycles(options).catch(() => ({ cycles: null }));
    const { unitResults, cycles } = await loadResultsWithRounds({ results: resultsService, cycles: { listCycles }, scope });
    return { ...unitResults, cycles };
};

const respondScope = (req) => ({
    ...unitScope(req),
    unitKey: req.query.unitKey,
    standardId: req.query.standardId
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
    workspaceService = unitWorkspaceService,
    misconceptionService = misconceptionSummaryService,
    reteachService = reteachCycleService,
    responses = respondService,
    mistakeQuestions = mistakeQuestionService,
    packService = supportPackService,
    promptService = supportPromptService,
    standardPrompts = standardPromptService,
    historyService = standardHistoryService,
    liveGroupService = standardLiveGroupService,
    overrideService = standardLevelOverrideService,
    currentUnit = currentUnitService,
    summaryService = adminSummaryService,
    teacherSummary = teacherSummaryService,
    supportWork = supportWorkService,
    studentMessages = studentMessageService,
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
    getUnitResultsController: createJsonHandler(200, ({ req }) => {
        const scope = { ...resultsScope(req), unitKey: req.params.unitKey };
        return req.query.rounds === 'true'
            ? resultsAndRounds({ resultsService, reteachService, scope })
            : resultsService.getUnitResults(scope);
    }),
    openUnitWorkspaceController: createJsonHandler(200, ({ req }) => workspaceService.open({
        req,
        ...unitScope(req),
        unitKey: req.query.unitKey,
        allStandards: req.query.allStandards === 'true',
        viewSources: req.query.sources,
        viewPeriod: req.query.period
    })),
    getClassResultsController: createJsonHandler(200, ({ req }) => (
        req.query.rounds === 'true'
            ? resultsAndRounds({ resultsService, reteachService, scope: resultsScope(req) })
            : resultsService.getClassResults(resultsScope(req))
    )),
    getAdminSummaryController: createJsonHandler(200, ({ req }) => summaryService.getSummary({
        req,
        academicYear: req.query.academicYear,
        viewPeriod: req.query.period
    })),
    getTeacherSummaryController: createJsonHandler(200, ({ req }) => teacherSummary.getSummary({
        req,
        academicYear: req.query.academicYear,
        classId: req.query.classId,
        refresh: req.query.refresh === '1'
    })),
    getTeacherClassLevelsController: createJsonHandler(200, ({ req }) => teacherSummary.getClassLevels({
        req,
        academicYear: req.query.academicYear,
        classId: req.query.classId,
        viewPeriod: req.query.period,
        refresh: req.query.refresh === '1'
    })),
    getSupportWorkController: createJsonHandler(200, ({ req }) => supportWork.listForTeacher({
        req,
        academicYear: req.query.academicYear
    })),
    sendStudentMessagesController: createJsonHandler(201, ({ req }) => studentMessages.send({
        req,
        cycleId: req.params.id,
        kind: req.body.kind,
        studentIds: req.body.studentIds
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
    getRespondPreviewController: createJsonHandler(200, ({ req }) => responses.getPreview({
        req, ...respondScope(req), studentIds: req.query.studentIds, roundId: req.query.roundId, purpose: req.query.purpose
    })),
    getMistakesController: createJsonHandler(200, ({ req }) => mistakeQuestions.getMistakes({
        req, ...respondScope(req), studentIds: req.query.studentIds
    })),
    writeTeachingController: createJsonHandler(200, ({ req }) => mistakeQuestions.writeTeaching({
        req, ...respondScope(req), studentIds: req.body.studentIds, language: req.body.language
    })),
    writeQuestionsController: createJsonHandler(200, ({ req }) => mistakeQuestions.writeQuestions({
        req,
        ...respondScope(req),
        studentIds: req.body.studentIds,
        count: req.body.count,
        language: req.body.language,
        avoid: req.body.avoid
    })),
    sendPracticeController: createJsonHandler(201, ({ req }) => responses.send({
        req, ...respondScope(req), body: req.body
    })),
    assessStudentsController: createJsonHandler(201, ({ req }) => responses.assess({
        req, ...respondScope(req), body: req.body
    })),
    saveSupportLessonController: createJsonHandler(201, ({ req }) => responses.saveLesson({
        req, ...respondScope(req), body: req.body
    })),
    recordInPersonController: createJsonHandler(201, ({ req }) => responses.recordInPerson({
        req, ...respondScope(req), body: req.body
    })),
    sendReportQuizController: createJsonHandler(201, ({ req }) => responses.sendReportQuiz({
        req, id: req.params.id, body: req.body
    })),
    addQuickCheckController: createJsonHandler(200, ({ req }) => responses.addQuickCheck({
        req, id: req.params.id, questions: req.body.questions, title: req.body.title
    })),
    withdrawPracticeController: createJsonHandler(200, ({ req }) => responses.withdraw({
        req, id: req.params.id, closeForOthers: req.body.closeForOthers
    })),
    addRoundStudentsController: createJsonHandler(200, ({ req }) => responses.addStudents({
        req, id: req.params.id, studentIds: req.body.studentIds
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
        studentId: req.params.studentId,
        viewPeriod: req.query.period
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
    openUnitWorkspaceController: openUnitWorkspace,
    getClassResultsController: getClassResults,
    getAdminSummaryController: getAdminSummary,
    getTeacherSummaryController: getTeacherSummary,
    getTeacherClassLevelsController: getTeacherClassLevels,
    getSupportWorkController: getSupportWork,
    sendStudentMessagesController: sendStudentMessages,
    getMisconceptionSummaryController: getMisconceptionSummary,
    createReteachCycleController: createReteachCycle,
    listReteachCyclesController: listReteachCycles,
    getReteachCycleController: getReteachCycle,
    updateReteachCycleController: updateReteachCycle,
    getRespondPreviewController: getRespondPreview,
    getMistakesController: getMistakes,
    writeQuestionsController: writeQuestions,
    writeTeachingController: writeTeaching,
    sendPracticeController: sendPractice,
    assessStudentsController: assessStudents,
    saveSupportLessonController: saveSupportLesson,
    recordInPersonController: recordInPerson,
    sendReportQuizController: sendReportQuiz,
    addQuickCheckController: addQuickCheck,
    withdrawPracticeController: withdrawPractice,
    addRoundStudentsController: addRoundStudents,
    getSupportPackController: getSupportPack,
    createSupportPackController: createSupportPack,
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
