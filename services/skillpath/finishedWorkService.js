// Finished homework, classwork, quizzes and live lessons a class can practise
// again. Read only: nothing here writes to the work, its marks or its results.
import mongoose from 'mongoose';
import Assignment from '../../models/Assignment.js';
import AssignmentType from '../../models/AssignmentType.js';
import CurriculumUnitAssessment from '../../models/CurriculumUnitAssessment.js';
import GoogleFormGrading from '../../models/GoogleFormGrading.js';
import GoogleFormQuestionStandard from '../../models/GoogleFormQuestionStandard.js';
import GoogleFormSubmission from '../../models/GoogleFormSubmission.js';
import Grade from '../../models/Grade.js';
import LiveLesson from '../../models/LiveLesson.js';
import LiveSession from '../../models/LiveSession.js';
import SkillpathDraft from '../../models/SkillpathDraft.js';
import Standard from '../../models/Standard.js';
import StandardAssignment from '../../models/StandardAssignment.js';
import StandardQuestionPool from '../../models/StandardQuestionPool.js';
import StandardsGradebookEntry from '../../models/StandardsGradebookEntry.js';
import { ASSESSMENT_KIND, deriveAssessmentKind } from '../../utils/assessmentKind.js';
import { fail, requireTeaching } from './access.js';
import { createDraftFromWork } from './draftService.js';
import {
    googleFormWorkState,
    inAppWorkState,
    liveLessonWorkState,
    questionsFromForm,
    questionsFromPool,
    questionsFromSlides,
    WORK_KINDS
} from './finishedWork.js';

const LIST_LIMIT = 60;
const id = (value) => String(value?._id || value || '');
const byKey = (rows, field) => rows.reduce((map, row) => {
    const key = id(row[field]);
    map.set(key, [...(map.get(key) || []), row]);
    return map;
}, new Map());

// A unit test planned on the curriculum map is a test, whatever its type says.
const unitTestIds = async ({ schoolId, classId }) => {
    const rows = await CurriculumUnitAssessment.find({ school: schoolId, class: classId, role: { $in: ['unit_test', 'performance_task'] } })
        .select('standardAssignment googleFormAssignment')
        .lean();
    return new Set(rows.flatMap((row) => [row.standardAssignment, row.googleFormAssignment]).filter(Boolean).map(String));
};

const inAppWork = async ({ schoolId, classId, subjectId, workId, unitTests, now }) => {
    const works = await StandardAssignment.find({
        school: schoolId, class: classId, subject: subjectId, isActive: { $ne: false }, ...(workId ? { _id: workId } : {})
    })
        .select('title standard practiceConfig assessmentConfig gradebookCategory dueDate isActive supportLink questionWorkflow')
        .sort({ createdAt: -1 }).limit(LIST_LIMIT).lean();
    if (works.length === 0) return [];
    const workIds = works.map((work) => work._id);
    const [standards, entries, linked] = await Promise.all([
        Standard.find({ _id: { $in: works.map((work) => work.standard) } }).select('category').lean(),
        StandardsGradebookEntry.find({ school: schoolId, assignment: { $in: workIds } })
            .select('assignment status metadata.pendingReviewCount').lean(),
        Assignment.find({ school: schoolId, 'metadata.inAppQuiz.standardAssignmentId': { $in: [...workIds, ...workIds.map(String)] } })
            .select('title assignmentTypeKey metadata.inAppQuiz.standardAssignmentId').lean()
    ]);
    const standardBy = new Map(standards.map((row) => [id(row), row]));
    const entriesBy = byKey(entries, 'assignment');
    const linkedBy = new Map(linked.map((row) => [id(row.metadata?.inAppQuiz?.standardAssignmentId), row]));
    return works.map((work) => {
        const standard = standardBy.get(id(work.standard)) || null;
        const state = inAppWorkState({
            work, standard, now,
            linkedAssignment: linkedBy.get(id(work)) || null,
            entries: entriesBy.get(id(work)) || [],
            isUnitTest: unitTests.has(id(work))
        });
        return {
            kind: WORK_KINDS.IN_APP, workId: id(work), title: linkedBy.get(id(work))?.title || work.title, work, state,
            generalStandard: deriveAssessmentKind(work, standard) !== ASSESSMENT_KIND.STANDARDS_PRACTICE
        };
    });
};

const formWork = async ({ schoolId, classId, subjectId, workId, unitTests, now }) => {
    const assignments = await Assignment.find({
        school: schoolId, class: classId, subject: subjectId, status: { $ne: 'draft' },
        'metadata.googleForm.questions.0': { $exists: true }, ...(workId ? { _id: workId } : {})
    })
        .select('title status dueDate allowLateSubmission assignmentType assignmentTypeKey metadata.googleForm.questions')
        .sort({ createdAt: -1 }).limit(LIST_LIMIT).lean();
    if (assignments.length === 0) return [];
    const scope = { school: schoolId, assignment: { $in: assignments.map((row) => row._id) } };
    const [types, submissions, gradings, grades] = await Promise.all([
        AssignmentType.find({ _id: { $in: assignments.map((row) => row.assignmentType).filter(Boolean) } }).select('gradebookCategory').lean(),
        GoogleFormSubmission.find(scope).select('assignment student').lean(),
        GoogleFormGrading.find(scope).select('assignment student status').lean(),
        Grade.find(scope).select('assignment student').lean()
    ]);
    const typeBy = new Map(types.map((row) => [id(row), row.gradebookCategory]));
    const [submissionsBy, gradingsBy, gradesBy] = [submissions, gradings, grades].map((rows) => byKey(rows, 'assignment'));
    return assignments.map((assignment) => ({
        kind: WORK_KINDS.GOOGLE_FORM, workId: id(assignment), title: assignment.title, work: assignment,
        state: googleFormWorkState({
            assignment, now,
            typeCategory: typeBy.get(id(assignment.assignmentType)),
            submissions: submissionsBy.get(id(assignment)) || [],
            gradings: gradingsBy.get(id(assignment)) || [],
            grades: gradesBy.get(id(assignment)) || [],
            isUnitTest: unitTests.has(id(assignment))
        })
    }));
};

const liveWork = async ({ schoolId, classId, subjectId, workId }) => {
    const sessions = await LiveSession.find({ school: schoolId, classId, status: 'ended', ...(workId ? { lessonId: workId } : {}) })
        .select('lessonId status endedAt replayAvailable revealedSlideIds lessonSnapshot.title lessonSnapshot.slides')
        .sort({ endedAt: -1 }).limit(LIST_LIMIT).lean();
    if (sessions.length === 0) return [];
    const sessionsBy = byKey(sessions, 'lessonId');
    // The lesson decides the subject, so a science lesson never lands in English.
    const lessons = await LiveLesson.find({ _id: { $in: [...sessionsBy.keys()] }, school: schoolId, subjectId }).select('title').lean();
    return lessons.map((lesson) => {
        const state = liveLessonWorkState({ sessions: sessionsBy.get(id(lesson)) });
        return { kind: WORK_KINDS.LIVE_LESSON, workId: id(lesson), title: state.title || lesson.title, work: lesson, state };
    });
};

const loaders = { [WORK_KINDS.IN_APP]: inAppWork, [WORK_KINDS.GOOGLE_FORM]: formWork, [WORK_KINDS.LIVE_LESSON]: liveWork };

const countFor = (entry) => {
    if (entry.kind === WORK_KINDS.GOOGLE_FORM) return questionsFromForm({ assignment: entry.work });
    if (entry.kind === WORK_KINDS.LIVE_LESSON) return questionsFromSlides({ lessonId: entry.workId, slides: entry.state.slides });
    return null;
};

export const listFinishedWork = async (req, { classId, subjectId }, { now = new Date() } = {}) => {
    await requireTeaching(req, classId, subjectId);
    const scope = { schoolId: req.schoolId, classId, subjectId, now, unitTests: await unitTestIds({ schoolId: req.schoolId, classId }) };
    const found = (await Promise.all(Object.values(loaders).map((load) => load(scope)))).flat().filter((entry) => entry.state.offered);
    if (found.length === 0) return [];
    const [drafts, pools] = await Promise.all([
        SkillpathDraft.find({ school: req.schoolId, class: classId, sourceKey: { $in: found.map((entry) => `${entry.kind}:${entry.workId}`) } })
            .select('sourceKey rows.state').lean(),
        StandardQuestionPool.find({
            school: req.schoolId,
            assignment: { $in: found.filter((entry) => entry.kind === WORK_KINDS.IN_APP).map((entry) => entry.workId) }
        }).lean()
    ]);
    const draftBy = new Map(drafts.map((draft) => [draft.sourceKey, draft]));
    const poolBy = new Map(pools.map((pool) => [id(pool.assignment), pool]));
    return found
        .map((entry) => {
            const copied = countFor(entry) || questionsFromPool({ work: entry.work, pool: poolBy.get(entry.workId), generalStandard: entry.generalStandard });
            const draft = draftBy.get(`${entry.kind}:${entry.workId}`);
            return {
                kind: entry.kind,
                workId: entry.workId,
                title: entry.title,
                type: entry.state.label,
                closedAt: entry.state.closedAt || null,
                questions: copied.questions.length,
                leftOut: copied.leftOut,
                draftId: draft ? id(draft) : null,
                waiting: draft ? draft.rows.filter((row) => row.state === 'open').length : 0
            };
        })
        .filter((entry) => entry.questions > 0 || entry.draftId)
        .sort((a, b) => new Date(b.closedAt || 0) - new Date(a.closedAt || 0));
};

/** Opens the check page with the questions of one finished piece of work. */
export const addFinishedWork = async (req, { classId, subjectId, kind, workId }, { now = new Date() } = {}) => {
    await requireTeaching(req, classId, subjectId);
    const load = loaders[kind];
    if (!load || !mongoose.isValidObjectId(workId)) fail(400, 'WORK_NOT_FOUND', 'Choose a piece of work from the list.');
    const unitTests = await unitTestIds({ schoolId: req.schoolId, classId });
    const [entry] = await load({ schoolId: req.schoolId, classId, subjectId, workId, unitTests, now });
    // Checked again here, so a test or open work cannot be added by its id.
    if (!entry?.state.offered) fail(409, 'WORK_NOT_READY', 'This work is not finished yet, or its questions cannot be used.');
    let copied = null;
    if (kind === WORK_KINDS.IN_APP) {
        const pool = await StandardQuestionPool.findOne({ school: req.schoolId, assignment: workId }).lean();
        copied = questionsFromPool({ work: entry.work, pool, generalStandard: entry.generalStandard });
    } else if (kind === WORK_KINDS.GOOGLE_FORM) {
        const tags = await GoogleFormQuestionStandard.find({ school: req.schoolId, assignment: workId }).select('questionId standard').lean();
        copied = questionsFromForm({ assignment: entry.work, tags });
    } else {
        copied = countFor(entry);
    }
    return createDraftFromWork(req, { classId, subjectId, work: { kind, workId: entry.workId, title: entry.title, ...copied } });
};
