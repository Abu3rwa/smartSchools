import { asyncHandler } from '../middleware/errorHandler.js';
import { listTeachingClasses, requireTeaching } from '../services/skillpath/access.js';
import {
    acceptSuggestions,
    changeRow,
    createDraftFromCsv,
    discardDraft,
    draftView,
    loadDraft,
    publishDraft
} from '../services/skillpath/draftService.js';
import {
    editPublishedQuestion,
    listPublishedQuestions,
    removePublishedQuestion,
    teacherHome
} from '../services/skillpath/teacherHomeService.js';
import { addFinishedWork, listFinishedWork } from '../services/skillpath/finishedWorkService.js';
import { buildQuestionPrompt, buildQuestionTemplate } from '../services/skillpath/questionCsv.js';
import { listStandards } from '../services/skillpath/standardMatcher.js';

// Our own errors carry a status and a short code the page turns into words.
export const answer = (work) => asyncHandler(async (req, res) => {
    try {
        await work(req, res);
    } catch (error) {
        if (!error?.status || !error?.code) throw error;
        res.status(error.status).json({ success: false, code: error.code, message: error.message });
    }
});
const send = (res, data, status = 200) => res.status(status).json({ success: true, data });
const sendDraft = async (res, result, extra = {}, status = 200) => (
    send(res, { draft: await draftView(result.draft, result), ...extra }, status)
);

export const teachingClasses = answer(async (req, res) => send(res, { classes: await listTeachingClasses(req) }));

export const teachHome = answer(async (req, res) => send(res, await teacherHome(req, req.query)));

export const teachPrompt = answer(async (req, res) => {
    const { classDoc, subject } = await requireTeaching(req, req.query.classId, req.query.subjectId);
    const standards = await listStandards({ schoolId: req.schoolId, subjectId: subject._id, grade: classDoc.grade });
    send(res, { prompt: buildQuestionPrompt({ subjectName: subject.name, grade: classDoc.grade, standards }), standards: standards.length });
});

export const teachTemplate = answer(async (req, res) => {
    const { classDoc, subject } = await requireTeaching(req, req.query.classId, req.query.subjectId);
    const standards = await listStandards({ schoolId: req.schoolId, subjectId: subject._id, grade: classDoc.grade });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="skillpath-questions.csv"');
    res.send(buildQuestionTemplate(standards));
});

export const createDraft = answer(async (req, res) => {
    const result = await createDraftFromCsv(req, req.body || {});
    await sendDraft(res, result, { reopened: result.reopened }, result.reopened ? 200 : 201);
});
export const finishedWork = answer(async (req, res) => send(res, { work: await listFinishedWork(req, req.query) }));
export const createDraftFromFinishedWork = answer(async (req, res) => {
    const result = await addFinishedWork(req, req.body || {});
    await sendDraft(res, result, { reopened: result.reopened }, result.reopened ? 200 : 201);
});
export const getDraft = answer(async (req, res) => sendDraft(res, await loadDraft(req, req.params.id)));
export const updateDraftRow = answer(async (req, res) => sendDraft(res, await changeRow(req, req.params.id, req.params.rowId, req.body)));
export const acceptDraftSuggestions = answer(async (req, res) => sendDraft(res, await acceptSuggestions(req, req.params.id)));
export const deleteDraft = answer(async (req, res) => send(res, await discardDraft(req, req.params.id)));
export const publishDraftQuestions = answer(async (req, res) => {
    const expected = Number(req.body?.expected);
    const result = await publishDraft(req, req.params.id, { expected: Number.isInteger(expected) ? expected : undefined });
    await sendDraft(res, result, { published: result.published, already: result.already });
});

export const publishedQuestions = answer(async (req, res) => send(res, { questions: await listPublishedQuestions(req, req.query) }));
export const updatePublishedQuestion = answer(async (req, res) => {
    const result = await editPublishedQuestion(req, req.params.packId, req.params.itemId, req.body || {});
    if (result.problems.length > 0) return res.status(422).json({ success: false, code: 'QUESTION_PROBLEM', data: result, message: 'This question cannot be used yet.' });
    return send(res, result);
});
export const deletePublishedQuestion = answer(async (req, res) => send(res, await removePublishedQuestion(req, req.params.packId, req.params.itemId)));
