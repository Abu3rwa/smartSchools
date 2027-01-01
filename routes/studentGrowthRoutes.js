import express from 'express';
import { asyncHandler } from '../middleware/errorHandler.js';
import { protect, authorize } from '../middleware/auth.js';
import { requireSchoolContext } from '../middleware/tenantIsolation.js';
import { canManageBehaviorAdmin } from '../services/behavior/accessService.js';
import { listPlaces, savePlaces } from '../services/behavior/placesService.js';
import { getPdfChoices, makeClassPdf, makeStudentPdf, saveFamilyWords } from '../services/plpPdf/pdfService.js';
import { decideAward, listAwards } from '../services/studentGrowth/awardService.js';
import { readDraft } from '../services/studentGrowth/draftService.js';
import { getGoalLevels, getSuggestedGoals, giveGoal } from '../services/studentGrowth/goalService.js';
import { confirmNote, getWritePage, saveNote } from '../services/studentGrowth/noteService.js';
import { getClassTable, getFollowUp, getStudentPage } from '../services/studentGrowth/overviewService.js';
import { findRecordPlace } from '../services/studentGrowth/recordService.js';
import { getGrowthScope, getTeacherScope, growthError } from '../services/studentGrowth/scopeService.js';
import { validateTeacherBehavior as validate } from '../validators/teacherBehaviorValidators.js';
import {
    anyClassQuerySchema,
    awardBodySchema,
    awardsQuerySchema,
    classPdfBodySchema,
    classQuerySchema,
    confirmNoteBodySchema,
    draftBodySchema,
    familyWordsBodySchema,
    giveGoalBodySchema,
    noteBodySchema,
    noteParamSchema,
    pdfChoicesQuerySchema,
    placesBodySchema,
    recordParamSchema,
    recordQuerySchema,
    scopeQuerySchema,
    studentParamSchema,
    studentPdfBodySchema,
    suggestedGoalsQuerySchema
} from '../validators/studentGrowthValidators.js';

const router = express.Router();

router.use(protect);
router.use(requireSchoolContext);
router.use(authorize('teacher', 'admin', 'department_principal', 'super_admin', 'behavior_manager'));

const respond = (action, status = 200) => asyncHandler(async (req, res) => {
    res.status(status).json({ success: true, data: await action(req) });
});

router.get('/scope', validate({ querySchema: scopeQuerySchema }), respond(async (req) => ({
    ...await (req.query.teacherId ? getTeacherScope(req, req.query.teacherId) : getGrowthScope(req)), places: await listPlaces(req.schoolId)
})));
router.get('/write', validate({ querySchema: classQuerySchema }),
    respond((req) => getWritePage({ req, classId: req.query.classId })));
router.post('/notes', validate({ bodySchema: noteBodySchema }),
    respond((req) => saveNote({ req, payload: req.body }), 201));
router.post('/notes/read', validate({ bodySchema: draftBodySchema }),
    respond((req) => readDraft({ req, classId: req.body.classId, text: req.body.text })));
router.post('/notes/:noteId/confirm', validate({ paramsSchema: noteParamSchema, bodySchema: confirmNoteBodySchema }),
    respond((req) => confirmNote({ req, noteId: req.params.noteId, traitId: req.body.traitId })));

router.get('/follow-up', validate({ querySchema: anyClassQuerySchema }),
    respond((req) => getFollowUp({ req, classId: req.query.classId })));
router.get('/students', validate({ querySchema: classQuerySchema }),
    respond((req) => getClassTable({ req, classId: req.query.classId })));
router.get('/students/:studentId', validate({ paramsSchema: studentParamSchema }),
    respond((req) => getStudentPage({ req, studentId: req.params.studentId })));
router.get('/students/:studentId/goal-levels',
    validate({ paramsSchema: studentParamSchema, querySchema: classQuerySchema }),
    respond((req) => getGoalLevels({ req, studentId: req.params.studentId, classId: req.query.classId })));

// The Personal Learning Plan as pages to print. The browser saves the PDF.
router.get('/students/:studentId/pdf', validate({ paramsSchema: studentParamSchema, querySchema: pdfChoicesQuerySchema }),
    respond((req) => getPdfChoices({ req, studentId: req.params.studentId, period: req.query.period, recordId: req.query.recordId })));
router.post('/students/:studentId/pdf', validate({ paramsSchema: studentParamSchema, bodySchema: studentPdfBodySchema }),
    respond((req) => makeStudentPdf({ req, studentId: req.params.studentId, payload: req.body })));
router.put('/students/:studentId/family-words', validate({ paramsSchema: studentParamSchema, bodySchema: familyWordsBodySchema }),
    respond((req) => saveFamilyWords({ req, studentId: req.params.studentId, payload: req.body })));
router.post('/pdf/class', validate({ bodySchema: classPdfBodySchema }),
    respond((req) => makeClassPdf({ req, payload: req.body })));

// Where a PLP record's page is now, for addresses saved before the pages were joined.
router.get('/records/:recordId', validate({ paramsSchema: recordParamSchema, querySchema: recordQuerySchema }),
    respond((req) => findRecordPlace({ req, recordId: req.params.recordId, ...req.query })));

router.get('/suggested-goals', validate({ querySchema: suggestedGoalsQuerySchema }),
    respond((req) => getSuggestedGoals({ req, classId: req.query.classId, subjectId: req.query.subjectId })));
router.post('/goals', validate({ bodySchema: giveGoalBodySchema }),
    respond((req) => giveGoal({ req, payload: req.body }), 201));

router.get('/awards', validate({ querySchema: awardsQuerySchema }),
    respond((req) => listAwards({ req, ...req.query })));
router.post('/awards', validate({ bodySchema: awardBodySchema }),
    respond((req) => decideAward({ req, payload: req.body }), 201));

router.put('/places', validate({ bodySchema: placesBodySchema }), respond((req) => {
    if (!canManageBehaviorAdmin(req.user)) throw growthError(403, 'Only an admin can change the places.', 'ADMIN_ONLY');
    return savePlaces({ schoolId: req.schoolId, places: req.body.places, actorId: req.user._id });
}));

export default router;
