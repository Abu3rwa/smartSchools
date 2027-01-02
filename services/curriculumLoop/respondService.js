/**
 * Help for one student or a few: given in person, as practice, as a live lesson,
 * and the report quiz that follows.
 *
 * "Give practice" is one step. Send creates the practice, the optional quick
 * check and the support round together; until then nothing is saved, so closing
 * the window never looks like help was given. Undo hides what was sent while no
 * student has started it. Rounds, questions and access rules stay with the
 * services that already own them.
 */

import { assertCondition } from '../curriculum/curriculumErrors.js';
import { resolveTeacherProfile, isTeacherAuthorizedForClassSubject } from '../../helpers/teacherScoping.js';
import { mapWithConcurrency } from '../../utils/concurrency.js';
import logger from '../../utils/logger.js';
import { findFirstQuestionProblem, findRepeatedQuestion, questionKey, showsCode } from '../../utils/questionQuality.js';
import {
    buildDefaultAssignmentTitle,
    createStandardAssignmentWithPool,
    sanitizeImportedQuestions
} from '../standardAssignmentService.js';
import notificationService from '../notificationService.js';
import { assertClassSubjectStaffAccess, getUnitStandards, loadUnitForRequest } from './unitLookup.js';
import { IN_PERSON_ACTION } from '../../constants/curriculumLoop.js';
import { getEffectiveAssessmentPolicy } from '../academicExcellenceSettingsService.js';
import { SUPPORT_STEPS } from './decisions/supportOutcome.js';
import { canUndoRound, reteachCycleService } from './reteachCycleService.js';
import { buildSupportSlides, livePrompt } from './supportLessonSlides.js';
import { MAX_SUPPORT_PACK_COUNT, SUPPORT_PACK_DEFAULTS, supportPackService } from './supportPackService.js';
import LiveLesson from '../../models/LiveLesson.js';
import LiveSession from '../../models/LiveSession.js';
import Notification from '../../models/Notification.js';
import PracticeSession from '../../models/PracticeSession.js';
import ReteachCycle from '../../models/ReteachCycle.js';
import StandardAssignment from '../../models/StandardAssignment.js';
import StandardQuestionPool from '../../models/StandardQuestionPool.js';
import StandardsGradebookEntry from '../../models/StandardsGradebookEntry.js';
import Student from '../../models/Student.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const OPEN_PRACTICE_DAYS = 14;
const ABANDONED_SEND_MS = 2 * 60 * 1000;
const NOTIFY_CONCURRENCY = 4;
// Enough questions that one mistake does not decide the result by itself.
const REPORT_QUIZ_COUNT = 5;

const toId = (value) => (value ? String(value) : '');
const uniqueIds = (values) => [...new Set((values || []).map(toId).filter(Boolean))];

const sentItems = (cycle) => (cycle.actions || [])
    .filter((action) => action.refModel === 'StandardAssignment')
    .map((action) => action.refId);

const savedLesson = (cycle) => (cycle.actions || []).find((action) => action.refModel === 'LiveLesson');

const inBackground = (task) => {
    setImmediate(() => {
        task().catch((error) => logger.error('respond_notify_failed', { error: error?.message || String(error) }));
    });
};

// Students never see a standard code, and never read that a quiz is support.
const quizTitle = ({ title, standard }) => {
    const wanted = String(title || '').trim();
    if (wanted && !showsCode(wanted, standard.code)) return wanted;
    const name = String(standard.name || '').trim();
    return name && !showsCode(name, standard.code) ? `Quiz: ${name}` : 'Quiz';
};

const actionsOf = (cycle, type) => (cycle.actions || []).filter((action) => action.type === type);

// The quiz that waits for the practice, as opposed to a report quiz with its own press.
const isCheckAfterPractice = (action) => action.type === 'recheck' && !action.sendKey;

// A worked example has to fit on one slide and say why its answer is right.
const EXAMPLE_TYPES = ['multiple_choice', 'true_false', 'short_answer'];
const canBeExample = (question) => EXAMPLE_TYPES.includes(question.questionType)
    && Boolean(question.explanation) && !question.passageText;

export const createRespondService = ({
    models = {
        LiveLesson,
        LiveSession,
        Notification,
        PracticeSession,
        ReteachCycle,
        StandardAssignment,
        StandardQuestionPool,
        StandardsGradebookEntry,
        Student
    },
    rounds = reteachCycleService,
    materials = supportPackService,
    createAssignment = createStandardAssignmentWithPool,
    buildTitle = buildDefaultAssignmentTitle,
    sanitizeQuestions = sanitizeImportedQuestions,
    notifications = notificationService,
    loadUnit = loadUnitForRequest,
    assertAccess = assertClassSubjectStaffAccess,
    resolveTeacher = resolveTeacherProfile,
    canTeach = isTeacherAuthorizedForClassSubject,
    policyLoader = getEffectiveAssessmentPolicy,
    runInBackground = inBackground,
    now = () => new Date()
} = {}) => {
    const authorize = ({ req, classId, subjectId }) => assertAccess({ req, classId, subjectId, resolveTeacher, canTeach });

    const scopeOf = ({ classId, subjectId, academicYear, standardId, createdBy = null }) => ({
        class: classId,
        subject: subjectId,
        academicYear,
        standard: standardId,
        createdBy
    });

    const loadUnitScope = async ({ req, classId, subjectId, academicYear, unitKey, standardId }) => {
        const { map, unit } = await loadUnit({ req, classId, subjectId, academicYear, unitKey });
        assertCondition(
            getUnitStandards(unit).some((standard) => toId(standard.id) === toId(standardId)),
            404,
            'The skill is not part of this unit',
            { code: 'UNIT_STANDARD_NOT_FOUND' }
        );
        return scopeOf({ classId, subjectId, academicYear: String(map.academicYear || academicYear), standardId });
    };

    const loadRound = async ({ req, id }) => {
        const cycle = await models.ReteachCycle.findOne({ _id: id, school: req.schoolId });
        assertCondition(cycle, 404, 'Support round not found', { code: 'RETEACH_CYCLE_NOT_FOUND' });
        await authorize({ req, classId: toId(cycle.class), subjectId: toId(cycle.subject) });
        return cycle;
    };

    // Practice on this skill a student can still do, so nobody gets it twice by
    // accident. The teacher can still tick them.
    const loadOpenPractice = async ({ req, classId, subjectId, standardId, studentIds }) => {
        const recent = new Date(now().getTime() - OPEN_PRACTICE_DAYS * DAY_MS);
        const assignments = await models.StandardAssignment.find({
            school: req.schoolId,
            class: classId,
            subject: subjectId,
            standard: standardId,
            isActive: true,
            'practiceConfig.sessionType': { $ne: 'assessment' },
            'questionWorkflow.status': 'published',
            $or: [{ dueDate: { $gte: now() } }, { createdAt: { $gte: recent } }]
        }).select('students createdAt').sort({ createdAt: 1 }).lean();
        const sentAt = new Map();
        if (assignments.length === 0) return sentAt;

        const finished = await models.PracticeSession.find({
            school: req.schoolId,
            assignment: { $in: assignments.map((assignment) => assignment._id) },
            status: 'completed'
        }).select('assignment student').lean();
        const done = new Set(finished.map((session) => `${toId(session.assignment)}:${toId(session.student)}`));
        for (const assignment of assignments) {
            const named = (assignment.students || []).map(toId);
            for (const studentId of studentIds) {
                const isFor = named.length === 0 || named.includes(studentId);
                if (isFor && !done.has(`${toId(assignment._id)}:${studentId}`)) sentAt.set(studentId, assignment.createdAt);
            }
        }
        return sentAt;
    };

    // A quiz sent from these windows that a student has not handed in yet, so
    // nobody gets a second one. Deleting the quiz in Standards frees them.
    const loadOpenChecks = async ({ req, classId, subjectId, standardId, studentIds }) => {
        const quizzes = await models.StandardAssignment.find({
            school: req.schoolId,
            class: classId,
            subject: subjectId,
            standard: standardId,
            isActive: true,
            sendKey: { $type: 'string' },
            'practiceConfig.sessionType': 'assessment',
            'questionWorkflow.status': 'published'
        }).select('students createdAt').sort({ createdAt: 1 }).lean();
        const sentAt = new Map();
        if (quizzes.length === 0) return sentAt;

        const handedIn = await models.StandardsGradebookEntry.find({
            school: req.schoolId,
            assignment: { $in: quizzes.map((quiz) => quiz._id) },
            status: { $in: ['submitted', 'released'] }
        }).select('assignment student').lean();
        const done = new Set(handedIn.map((entry) => `${toId(entry.assignment)}:${toId(entry.student)}`));
        for (const quiz of quizzes) {
            for (const studentId of (quiz.students || []).map(toId)) {
                if (studentIds.includes(studentId) && !done.has(`${toId(quiz._id)}:${studentId}`)) sentAt.set(studentId, quiz.createdAt);
            }
        }
        return sentAt;
    };

    const loadQuestionsOf = async ({ req, actions }) => {
        const pools = await Promise.all(actions.map((action) => (
            models.StandardQuestionPool.findOne({ school: req.schoolId, assignment: action.refId })
                .select('questions.questionText').lean()
        )));
        return pools.flatMap((pool) => pool?.questions || []);
    };

    /** What the practice of a round already asked. */
    const loadPracticeQuestions = ({ req, cycle }) => loadQuestionsOf({ req, actions: actionsOf(cycle, 'practice') });

    const askedAloud = (cycle) => actionsOf(cycle, IN_PERSON_ACTION)
        .flatMap((action) => action.asked || [])
        .map((questionText) => ({ questionText }));

    /** Everything a round already asked: aloud, in practice and in earlier quizzes. */
    const loadAskedQuestions = async ({ req, id }) => {
        const cycle = await loadRound({ req, id });
        const sent = (cycle.actions || []).filter((action) => action.refModel === 'StandardAssignment');
        return [...askedAloud(cycle), ...await loadQuestionsOf({ req, actions: sent })];
    };

    // A lesson and a practice on the same skill should not ask the same questions.
    const loadUsedInSupport = async ({ req, cycle, type }) => {
        const rounds = await models.ReteachCycle.find({
            school: req.schoolId,
            class: cycle.class,
            subject: cycle.subject,
            academicYear: cycle.academicYear,
            standard: cycle.standard,
            status: { $ne: 'undone' },
            'actions.type': type
        }).select('actions').lean();
        const refIds = rounds.flatMap((round) => round.actions)
            .filter((action) => action.type === type && action.refId)
            .map((action) => action.refId);
        if (refIds.length === 0) return new Set();
        if (type === 'live_lesson') {
            const lessons = await models.LiveLesson.find({ _id: { $in: refIds }, school: req.schoolId })
                .select('slides.question.prompt').lean();
            return new Set(lessons.flatMap((lesson) => lesson.slides).map((slide) => questionKey(slide.question?.prompt)));
        }
        const pools = await models.StandardQuestionPool.find({ assignment: { $in: refIds }, school: req.schoolId })
            .select('questions.questionText questions.instruction').lean();
        return new Set(pools.flatMap((pool) => pool.questions).map((question) => questionKey(livePrompt(question))));
    };

    /** Everything the window shows before Send. Fast: no results are calculated. */
    const getPreview = async ({
        req, classId, subjectId, academicYear, unitKey, standardId, studentIds, roundId = '', purpose = 'practice'
    }) => {
        const isLesson = purpose === 'lesson';
        await authorize({ req, classId, subjectId });
        const ids = uniqueIds(studentIds);
        const cycle = await loadUnitScope({ req, classId, subjectId, academicYear, unitKey, standardId });
        const [context, atLimit, missedTexts, accounts, openPractice, openChecks, asked, used] = await Promise.all([
            materials.loadStandardContext({ req, cycle }),
            materials.listStudentsAtLimit({ req, cycle, studentIds: ids }),
            materials.loadMissedTexts({ req, cycle, studentIds: ids }),
            models.Student.find({ _id: { $in: ids }, school: req.schoolId, currentClass: classId }).select('user').lean(),
            loadOpenPractice({ req, classId, subjectId, standardId, studentIds: ids }),
            loadOpenChecks({ req, classId, subjectId, standardId, studentIds: ids }),
            roundId ? loadAskedQuestions({ req, id: roundId }) : [],
            loadUsedInSupport({ req, cycle, type: isLesson ? 'practice' : 'live_lesson' })
        ]);
        const reusable = await materials.loadReusableQuestions({
            req,
            cycle,
            missedTexts: new Set([...missedTexts, ...asked.map((question) => questionKey(question.questionText))]),
            standardCode: context.standard.code
        });
        const fresh = reusable.filter((question) => !used.has(questionKey(livePrompt(question))));
        const example = isLesson ? fresh.find(canBeExample) || null : null;
        const ready = fresh.filter((question) => question !== example);
        const readyQuestions = ready.slice(0, MAX_SUPPORT_PACK_COUNT * 2);

        return {
            subject: context.subjectName,
            grade: String(context.classDoc.grade ?? ''),
            standardName: context.standard.name || '',
            ...(isLesson ? { example } : {}),
            readyQuestions,
            defaults: { ...SUPPORT_PACK_DEFAULTS, quizCount: REPORT_QUIZ_COUNT },
            checkLimitReached: ids.length > 0 && atLimit.length === ids.length,
            students: accounts.map((student) => ({
                id: toId(student._id),
                hasAccount: Boolean(student.user),
                quizLimitReached: atLimit.includes(toId(student._id)),
                openPracticeSince: openPractice.get(toId(student._id)) || null,
                ...(openChecks.has(toId(student._id)) ? { openCheckSince: openChecks.get(toId(student._id)) } : {})
            }))
        };
    };

    const loadUserIds = async ({ req, classId, studentIds }) => {
        const students = await models.Student.find({
            _id: { $in: studentIds }, school: req.schoolId, currentClass: classId
        }).select('user').lean();
        return uniqueIds(students.map((student) => student.user));
    };

    const cleanQuestions = (questions, { required, standardCode }) => {
        const list = Array.isArray(questions) ? questions : [];
        if (list.length === 0 && !required) return [];
        assertCondition(list.length > 0, 400, 'Add at least one question', { code: 'RESPOND_NO_QUESTIONS' });
        assertCondition(list.length <= MAX_SUPPORT_PACK_COUNT, 400, `Use at most ${MAX_SUPPORT_PACK_COUNT} questions`, {
            code: 'RESPOND_TOO_MANY_QUESTIONS'
        });
        const { questions: clean, error } = sanitizeQuestions(list);
        assertCondition(!error, 400, error, { code: 'RESPOND_INVALID_QUESTION' });
        const weak = findFirstQuestionProblem(clean, { standardCode });
        assertCondition(!weak, 400, weak?.message, { code: 'RESPOND_WEAK_QUESTION' });
        return clean;
    };

    const assertNewToCheck = ({ practice, check }) => assertCondition(
        !findRepeatedQuestion(check, practice),
        400,
        'The quiz repeats a question these students already had',
        { code: 'RESPOND_REPEATED_QUESTION' }
    );

    const createItem = async ({ req, cycle, teacherId, context, students, questions, sessionType, dueDate = null, title, sendKey, supportLink, notifyStudents = true }) => {
        const { assignment } = await createAssignment({
            schoolId: req.schoolId,
            actorUserId: req.user?._id || null,
            standard: context.standard,
            subjectId: toId(cycle.subject),
            subjectName: context.subjectName,
            teacherId,
            classId: toId(cycle.class),
            students,
            dueDate,
            instructions: '',
            academicYear: String(cycle.academicYear || ''),
            semester: null,
            gradebookCategory: null,
            aiLanguages: ['en'],
            notifyParents: false,
            notifyStudents,
            sendKey,
            supportLink,
            title: title || buildTitle({ standard: context.standard, classDoc: context.classDoc, sessionType }),
            practiceConfig: { sessionType, questionLimit: questions.length },
            ...(sessionType === 'assessment' ? { assessmentConfig: {} } : {}),
            // The teacher has read these questions, so no second approval.
            questionWorkflow: { requireApprovalBeforeStudentAccess: false, status: 'published' },
            failOnGenerationError: true,
            importedQuestions: questions
        });
        return assignment;
    };

    const recordItem = ({ req, cycle, type, refId, sendResult, students, refModel = 'StandardAssignment' }) => models.ReteachCycle.updateOne(
        { _id: cycle._id, school: req.schoolId },
        {
            $push: { actions: { type, refModel, refId, ...(students ? { students } : {}), createdAt: now() } },
            ...(sendResult ? { $set: { sendResult } } : {})
        }
    );

    const hideItems = ({ req, ids }) => models.StandardAssignment.updateMany(
        { _id: { $in: ids }, school: req.schoolId },
        { $set: { isActive: false } }
    );

    /**
     * The quiz that opens for a student once their practice is finished. Students
     * who had every quiz the school allows get the practice alone.
     */
    const createQuickCheck = async ({ req, cycle, practiceId, sendResult, atLimit = [], ...item }) => {
        const students = item.students.filter((studentId) => !atLimit.includes(toId(studentId)));
        let check = null;
        try {
            check = await createItem({
                req, cycle, ...item, students, title: quizTitle({ title: item.title, standard: item.context.standard }), sessionType: 'assessment',
                // Saved with the check, so it is never open before the practice is done.
                supportLink: { reteachCycle: cycle._id, unlockAfter: practiceId }
            });
            const result = { ...sendResult, checkSent: true, checkCount: item.questions.length };
            await recordItem({
                req, cycle, type: 'recheck', refId: check._id, sendResult: result,
                ...(students.length < item.students.length ? { students } : {})
            });
            return result;
        } catch (error) {
            logger.error('respond_quick_check_failed', { roundId: toId(cycle._id), error: error?.message || String(error) });
            if (check?._id) await hideItems({ req, ids: [check._id] });
            return null;
        }
    };

    const notifyStudents = ({ req, assignment, studentIds, typeName = 'Practice' }) => runInBackground(async () => {
        await mapWithConcurrency(studentIds, NOTIFY_CONCURRENCY, async (studentId) => {
            const stillOpen = await models.StandardAssignment.exists({
                _id: assignment._id, school: req.schoolId, isActive: true
            });
            if (!stillOpen) return;
            try {
                await notifications.sendStudentAssignmentPostedNotification({
                    studentId,
                    assignment: {
                        _id: assignment._id,
                        title: assignment.title,
                        assignmentTypeName: typeName,
                        assignmentTypeKey: 'standard_assignment',
                        dueDate: assignment.dueDate || null,
                        instructions: ''
                    },
                    createdBy: req.user?._id || null
                });
            } catch (error) {
                logger.warn('respond_student_notice_failed', { studentId, error: error?.message || String(error) });
            }
        });
    });

    const cancelRound = async ({ req, cycle }) => {
        cycle.status = 'undone';
        cycle.sendKey = undefined;
        await cycle.save();
        await rounds.giveBackStudents({ req, cycle, studentIds: (cycle.students || []).map(toId) });
    };

    // A repeated Send answers with what the first one did.
    const answerRepeatedSend = async ({ req, sendKey }) => {
        const earlier = await models.ReteachCycle.findOne({ school: req.schoolId, sendKey });
        if (!earlier) return null;
        await authorize({ req, classId: toId(earlier.class), subjectId: toId(earlier.subject) });
        if (earlier.sendResult) return earlier.sendResult;
        const abandoned = now() - new Date(earlier.createdAt) > ABANDONED_SEND_MS;
        assertCondition(abandoned, 409, 'This practice is already being sent', { code: 'RESPOND_IN_PROGRESS' });
        await cancelRound({ req, cycle: earlier });
        return null;
    };

    const startRound = async ({ req, body, ...scope }) => {
        let round;
        try {
            round = await rounds.createCycle({
                req,
                ...scope,
                decision: body.decision,
                studentIds: uniqueIds(body.studentIds),
                requireSupport: true,
                sendKey: body.sendKey
            });
        } catch (error) {
            assertCondition(error?.code !== 11000, 409, 'This practice is already being sent', { code: 'RESPOND_IN_PROGRESS' });
            throw error;
        }
        return { round, cycle: await models.ReteachCycle.findOne({ _id: round.id, school: req.schoolId }) };
    };

    const send = async ({ req, classId, subjectId, academicYear, unitKey, standardId, body }) => {
        await authorize({ req, classId, subjectId });
        const scope = scopeOf({ classId, subjectId, academicYear, standardId });
        const studentIds = uniqueIds(body.studentIds);
        const [repeated, context, atLimit] = await Promise.all([
            answerRepeatedSend({ req, sendKey: body.sendKey }),
            materials.loadStandardContext({ req, cycle: scope }),
            body.check?.length > 0 ? materials.listStudentsAtLimit({ req, cycle: scope, studentIds }) : []
        ]);
        if (repeated) return repeated;

        const standardCode = context.standard.code;
        const practice = cleanQuestions(body.practice, { required: true, standardCode });
        const check = cleanQuestions(body.check, { required: false, standardCode });
        assertNewToCheck({ practice, check });
        const sessionType = body.sessionType === 'homework' ? 'homework' : 'classwork';
        assertCondition(check.length === 0 || atLimit.length < studentIds.length, 409, 'The quiz limit for this skill is reached', {
            code: 'REASSESSMENT_CAP_REACHED'
        });
        const teacherId = await materials.resolvePackTeacher({ req, cycle: scope, classDoc: context.classDoc });

        const { round, cycle } = await startRound({ req, classId, subjectId, academicYear, unitKey, standardId, body });
        const item = { teacherId, context, students: round.studentIds, notifyStudents: body.notifyStudents !== false };

        let assignment = null;
        let result;
        try {
            assignment = await createItem({
                req, cycle, ...item, questions: practice, sessionType, dueDate: body.dueDate || null, title: body.title
            });
            result = {
                roundId: round.id,
                studentCount: round.studentIds.length,
                practiceCount: practice.length,
                checkAsked: check.length > 0,
                checkSent: false
            };
            await recordItem({ req, cycle, type: 'practice', refId: assignment._id, sendResult: result });
        } catch (error) {
            const halfMade = assignment?._id || error?.data?.assignmentId;
            if (halfMade) await hideItems({ req, ids: [halfMade] });
            await cancelRound({ req, cycle });
            throw error;
        }

        if (check.length > 0) {
            result = await createQuickCheck({
                req, cycle, practiceId: assignment._id, sendResult: result, atLimit, ...item, questions: check, title: body.checkTitle
            }) || result;
        }
        if (item.notifyStudents) notifyStudents({ req, assignment, studentIds: round.studentIds });
        return result;
    };

    const answerRepeatedAssess = async ({ req, sendKey }) => {
        const earlier = await models.StandardAssignment.findOne({ school: req.schoolId, sendKey })
            .select('class subject students createdAt').lean();
        if (!earlier) return null;
        await authorize({ req, classId: toId(earlier.class), subjectId: toId(earlier.subject) });
        const isSent = await models.StandardQuestionPool.exists({
            school: req.schoolId, assignment: earlier._id, status: 'published'
        });
        if (isSent) return { assignmentId: toId(earlier._id), studentCount: earlier.students.length };
        const abandoned = now() - new Date(earlier.createdAt) > ABANDONED_SEND_MS;
        assertCondition(abandoned, 409, 'This check is already being sent', { code: 'RESPOND_IN_PROGRESS' });
        await discardAssess({ req, id: earlier._id });
        return null;
    };

    const discardAssess = ({ req, id }) => models.StandardAssignment.updateOne(
        { _id: id, school: req.schoolId },
        { $set: { isActive: false }, $unset: { sendKey: 1 } }
    );

    /** One quiz for each press of Send. A half-made one is hidden, so the teacher can try again. */
    const createKeyedQuiz = async ({ req, sendKey, ...item }) => {
        try {
            return await createItem({ req, ...item, sessionType: 'assessment', sendKey });
        } catch (error) {
            assertCondition(error?.code !== 11000, 409, 'This check is already being sent', { code: 'RESPOND_IN_PROGRESS' });
            const halfMade = await models.StandardAssignment.findOne({ school: req.schoolId, sendKey })
                .select('_id').lean();
            if (halfMade) await discardAssess({ req, id: halfMade._id });
            throw error;
        }
    };

    /**
     * Checks students who have no score on a skill yet. It is not support, so no
     * round starts and it does not count towards the re-check limit.
     */
    const assess = async ({ req, classId, subjectId, academicYear, unitKey, standardId, body }) => {
        await authorize({ req, classId, subjectId });
        const repeated = await answerRepeatedAssess({ req, sendKey: body.sendKey });
        if (repeated) return repeated;

        const scope = await loadUnitScope({ req, classId, subjectId, academicYear, unitKey, standardId });
        const context = await materials.loadStandardContext({ req, cycle: scope });
        const questions = cleanQuestions(body.questions, { required: true, standardCode: context.standard.code });
        const studentIds = uniqueIds(body.studentIds);
        const enrolled = await models.Student.find({
            _id: { $in: studentIds }, school: req.schoolId, currentClass: classId
        }).select('_id').lean();
        assertCondition(enrolled.length === studentIds.length, 400, 'One of these students is not in this class', {
            code: 'RETEACH_CYCLE_UNKNOWN_STUDENT'
        });
        const waiting = await loadOpenChecks({ req, classId, subjectId, standardId, studentIds });
        assertCondition(waiting.size === 0, 409, 'This student already has a quiz that is not finished', {
            code: 'RESPOND_QUIZ_OPEN', details: { studentIds: [...waiting.keys()] }
        });
        const teacherId = await materials.resolvePackTeacher({ req, cycle: scope, classDoc: context.classDoc });

        const notify = body.notifyStudents !== false;
        const assignment = await createKeyedQuiz({
            req, cycle: scope, teacherId, context, students: studentIds, questions, title: body.title, sendKey: body.sendKey,
            notifyStudents: notify
        });
        if (notify) notifyStudents({ req, assignment, studentIds, typeName: 'Quick check' });
        return { assignmentId: toId(assignment._id), studentCount: studentIds.length };
    };

    /* ---------- help given in person ---------- */

    const findRecordedHelp = async ({ req, sendKey }) => {
        const cycle = await models.ReteachCycle.findOne({ school: req.schoolId, 'actions.sendKey': sendKey }).lean();
        const action = cycle && actionsOf(cycle, IN_PERSON_ACTION).find((entry) => entry.sendKey === sendKey);
        if (!action) return null;
        await authorize({ req, classId: toId(cycle.class), subjectId: toId(cycle.subject) });
        return { roundId: toId(cycle._id), studentId: toId(action.student), result: action.result };
    };

    /**
     * The teacher explained a skill to one student and says how it went. It
     * never changes a level or a score. The student's open round keeps the
     * record; without one, a round starts for this student.
     */
    const recordInPerson = async ({ req, classId, subjectId, academicYear, unitKey, standardId, body }) => {
        await authorize({ req, classId, subjectId });
        const { sendKey, studentId } = body;
        const recorded = await findRecordedHelp({ req, sendKey });
        if (recorded) return recorded;

        const { academicYear: year } = await loadUnitScope({ req, classId, subjectId, academicYear, unitKey, standardId });
        const action = {
            type: IN_PERSON_ACTION,
            student: studentId,
            result: body.result,
            ...(body.note ? { note: body.note } : {}),
            ...(body.asked?.length > 0 ? { asked: body.asked } : {}),
            sendKey,
            createdBy: req.user?._id || null,
            createdAt: now()
        };
        // A student who is Done in a round has finished it: new help is a new round.
        const running = {
            school: req.schoolId,
            class: classId,
            subject: subjectId,
            academicYear: year,
            standard: standardId,
            status: 'open',
            students: studentId,
            'completed.student': { $ne: studentId }
        };
        const round = await models.ReteachCycle.findOne(running).sort({ createdAt: -1 }).select('_id').lean();
        if (round) {
            const { modifiedCount } = await models.ReteachCycle.updateOne(
                { ...running, _id: round._id, 'actions.sendKey': { $ne: sendKey } },
                { $push: { actions: action } }
            );
            if (modifiedCount > 0) return { roundId: toId(round._id), studentId: toId(studentId), result: body.result };
            const repeated = await findRecordedHelp({ req, sendKey });
            if (repeated) return repeated;
        }

        try {
            const started = await rounds.createCycle({
                req,
                classId,
                subjectId,
                academicYear: year,
                unitKey,
                standardId,
                decision: 'individual',
                studentIds: [toId(studentId)],
                requireSupport: true,
                sendKey,
                firstAction: action
            });
            return { roundId: started.id, studentId: toId(studentId), result: body.result };
        } catch (error) {
            const repeated = error?.code === 11000 ? await findRecordedHelp({ req, sendKey }) : null;
            if (repeated) return repeated;
            throw error;
        }
    };

    /* ---------- the report quiz ---------- */

    const recordReportQuiz = async ({ req, roundId, quizId, studentIds, sendKey }) => {
        const { modifiedCount } = await models.ReteachCycle.updateOne(
            { _id: roundId, school: req.schoolId, status: 'open', 'actions.sendKey': { $ne: sendKey } },
            {
                $push: {
                    actions: {
                        type: 'recheck',
                        refModel: 'StandardAssignment',
                        refId: quizId,
                        students: studentIds,
                        sendKey,
                        createdBy: req.user?._id || null,
                        createdAt: now()
                    }
                }
            }
        );
        return modifiedCount > 0;
    };

    // Each chosen student must be in the round, still need the quiz, and have
    // had help. A student who already has a quiz gets no second one.
    const assertReadyForQuiz = async ({ req, id, cycle, studentIds }) => {
        const inRound = new Set(cycle.students.map(toId));
        assertCondition(studentIds.every((studentId) => inRound.has(studentId)), 400, 'One of these students is not in this support round', {
            code: 'RETEACH_CYCLE_UNKNOWN_STUDENT'
        });
        const [{ cycle: round }, policy, atLimit] = await Promise.all([
            rounds.getCycle({ req, id }),
            policyLoader(req.schoolId),
            materials.listStudentsAtLimit({ req, cycle, studentIds })
        ]);
        const chosen = round.outcomes.students.filter((student) => studentIds.includes(student.studentId));
        const refuse = (students, message, code) => assertCondition(students.length === 0, 409, message, {
            code, details: { studentIds: students.map((student) => student.studentId) }
        });
        refuse(chosen.filter(({ step }) => step === SUPPORT_STEPS.DONE), 'This student already passed', 'RESPOND_ALREADY_DONE');
        refuse(
            chosen.filter(({ step }) => [SUPPORT_STEPS.QUIZ_SENT, SUPPORT_STEPS.WAITING_FOR_MARKING].includes(step)),
            'This student already has a quiz that is not finished',
            'RESPOND_QUIZ_OPEN'
        );
        if (policy?.reassessment?.correctiveRequired !== false) {
            refuse(chosen.filter(({ hadHelp }) => !hadHelp), 'Help this student first', 'REASSESSMENT_CORRECTIVE_REQUIRED');
        }
        refuse(chosen.filter(({ studentId }) => atLimit.includes(studentId)), 'The quiz limit for this skill is reached', 'REASSESSMENT_CAP_REACHED');
    };

    // A quiz that still waits for the practice would be a second one. Nobody has
    // seen it yet, so it is taken back from these students.
    const takeBackLockedQuizzes = async ({ req, cycle, studentIds }) => {
        const locked = await models.StandardAssignment.find({
            _id: { $in: cycle.actions.filter(isCheckAfterPractice).map((action) => action.refId) },
            school: req.schoolId,
            isActive: true,
            'supportLink.unlockAfter': { $ne: null }
        }).select('students').lean();
        for (const quiz of locked) {
            const started = uniqueIds(await models.StandardsGradebookEntry.distinct('student', {
                school: req.schoolId, assignment: quiz._id, status: { $ne: 'not_started' }
            }));
            const leaving = studentIds.filter((studentId) => !started.includes(studentId));
            const named = quiz.students?.length > 0 ? quiz.students : cycle.students;
            const staying = named.map(toId).filter((studentId) => !leaving.includes(studentId));
            if (staying.length === named.length) continue;
            // A quiz that names nobody would be open to the whole class.
            await models.StandardAssignment.updateOne(
                { _id: quiz._id, school: req.schoolId },
                { $set: staying.length > 0 ? { students: staying } : { isActive: false } }
            );
        }
    };

    /** The quiz that counts on the report card, for some or all students of a round. It opens at once. */
    const sendReportQuiz = async ({ req, id, body }) => {
        const { sendKey } = body;
        const cycle = await loadRound({ req, id });
        const repeated = await answerRepeatedAssess({ req, sendKey });
        if (repeated) {
            // The first press may have stopped between the quiz and its record.
            const quiz = await models.StandardAssignment.findOne({
                _id: repeated.assignmentId, school: req.schoolId, 'supportLink.reteachCycle': cycle._id
            }).select('students').lean();
            if (quiz) {
                await recordReportQuiz({ req, roundId: cycle._id, quizId: quiz._id, studentIds: quiz.students.map(toId), sendKey });
            }
            return { roundId: toId(cycle._id), ...repeated };
        }
        assertCondition(cycle.status === 'open', 409, 'This support round is closed', { code: 'RETEACH_CYCLE_CLOSED' });

        const studentIds = uniqueIds(body.studentIds);
        await assertReadyForQuiz({ req, id, cycle, studentIds });
        const context = await materials.loadStandardContext({ req, cycle });
        const questions = cleanQuestions(body.questions, { required: true, standardCode: context.standard.code });
        assertNewToCheck({
            practice: [...askedAloud(cycle), ...await loadPracticeQuestions({ req, cycle })], check: questions
        });
        const teacherId = await materials.resolvePackTeacher({ req, cycle, classDoc: context.classDoc });

        const assignment = await createKeyedQuiz({
            req, cycle, teacherId, context, students: studentIds, questions, sendKey,
            title: quizTitle({ title: body.title, standard: context.standard }),
            supportLink: { reteachCycle: cycle._id, unlockAfter: null },
            notifyStudents: body.notifyStudents !== false
        });
        const isRecorded = await recordReportQuiz({ req, roundId: cycle._id, quizId: assignment._id, studentIds, sendKey });
        if (!isRecorded) await discardAssess({ req, id: assignment._id });
        assertCondition(isRecorded, 409, 'This support round is closed', { code: 'RETEACH_CYCLE_CLOSED' });
        await takeBackLockedQuizzes({ req, cycle, studentIds });
        if (body.notifyStudents !== false) notifyStudents({ req, assignment, studentIds, typeName: 'Quiz' });
        return { roundId: toId(cycle._id), assignmentId: toId(assignment._id), studentCount: studentIds.length };
    };

    /**
     * Saves a live lesson for the chosen students, or for the whole class. It
     * tells nobody: students hear about it when the teacher starts it.
     */
    const saveLesson = async ({ req, classId, subjectId, academicYear, unitKey, standardId, body }) => {
        await authorize({ req, classId, subjectId });
        const repeated = await answerRepeatedSend({ req, sendKey: body.sendKey });
        if (repeated) return repeated;

        const { standard, classDoc, subjectName } = await materials.loadStandardContext({
            req, cycle: scopeOf({ classId, subjectId, academicYear, standardId })
        });
        assertCondition(
            ![body.explanation, body.example].some((value) => showsCode(String(value || ''), standard.code)),
            400,
            'The explanation or example shows a standard code',
            { code: 'RESPOND_TEACHING_SHOWS_CODE' }
        );
        const slides = buildSupportSlides({
            explanation: body.explanation,
            example: body.example,
            language: body.language,
            goal: { title: standard.name || standard.description, text: standard.name ? standard.description : '' },
            questions: cleanQuestions(body.questions, { required: true, standardCode: standard.code }),
            standardId,
            salt: body.sendKey
        });
        assertCondition(slides, 400, 'A question is too long for a live lesson', { code: 'RESPOND_LIVE_QUESTION' });
        const participantIds = body.onlyChosen
            ? await loadUserIds({ req, classId, studentIds: uniqueIds(body.studentIds) })
            : [];
        assertCondition(!body.onlyChosen || participantIds.length > 0, 400, 'None of these students can sign in', {
            code: 'RESPOND_NO_ACCOUNTS'
        });

        const { round, cycle } = await startRound({ req, classId, subjectId, academicYear, unitKey, standardId, body });
        let lesson = null;
        try {
            lesson = await models.LiveLesson.create({
                school: req.schoolId,
                ownerId: req.user._id,
                classId,
                subjectId,
                academicYear: String(cycle.academicYear || academicYear),
                title: String(body.title || standard.name || '').slice(0, 200),
                subject: subjectName.slice(0, 120),
                grade: String(classDoc.grade ?? ''),
                language: body.language || 'en',
                ...(participantIds.length > 0 ? { participantIds } : {}),
                slides
            });
            const result = { roundId: round.id, lessonId: toId(lesson._id), studentCount: round.studentIds.length };
            await recordItem({ req, cycle, type: 'live_lesson', refModel: 'LiveLesson', refId: lesson._id, sendResult: result });
            return result;
        } catch (error) {
            if (lesson) await models.LiveLesson.deleteOne({ _id: lesson._id, school: req.schoolId });
            await cancelRound({ req, cycle });
            throw error;
        }
    };

    /** Adds the quick check when Send could only create the practice. */
    const addQuickCheck = async ({ req, id, questions, title }) => {
        const cycle = await loadRound({ req, id });
        assertCondition(cycle.status === 'open', 409, 'This support round is closed', { code: 'RETEACH_CYCLE_CLOSED' });
        const practice = cycle.actions.find((action) => action.type === 'practice');
        assertCondition(practice, 409, 'Give the practice first', { code: 'REASSESSMENT_CORRECTIVE_REQUIRED' });
        if (cycle.actions.some((action) => action.type === 'recheck')) return cycle.sendResult;
        const context = await materials.loadStandardContext({ req, cycle });
        const clean = cleanQuestions(questions, { required: true, standardCode: context.standard.code });
        assertNewToCheck({ practice: await loadPracticeQuestions({ req, cycle }), check: clean });
        const atLimit = await materials.listStudentsAtLimit({ req, cycle, studentIds: cycle.students.map(toId) });
        assertCondition(atLimit.length < cycle.students.length, 409, 'The quiz limit for this skill is reached', {
            code: 'REASSESSMENT_CAP_REACHED'
        });
        const result = await createQuickCheck({
            req,
            cycle,
            practiceId: practice.refId,
            sendResult: cycle.sendResult || { roundId: toId(cycle._id) },
            teacherId: await materials.resolvePackTeacher({ req, cycle, classDoc: context.classDoc }),
            context,
            atLimit,
            students: cycle.students.map(toId),
            questions: clean,
            title
        });
        assertCondition(result, 502, 'The quick check was not added. Try again.', { code: 'RESPOND_CHECK_FAILED' });
        return result;
    };

    /** Opening the quick check counts as finished: it only opens after the practice. */
    const loadStudentProgress = async ({ req, itemIds }) => {
        const scope = { school: req.schoolId, assignment: { $in: itemIds } };
        const [practising, practised, checking] = await Promise.all([
            models.PracticeSession.distinct('student', scope),
            models.PracticeSession.distinct('student', { ...scope, status: 'completed' }),
            models.StandardsGradebookEntry.distinct('student', { ...scope, status: { $ne: 'not_started' } })
        ]);
        return {
            started: uniqueIds([...practising, ...checking]),
            finished: uniqueIds([...practised, ...checking])
        };
    };

    const removeNotices = async ({ req, itemIds, keepStudentIds = [] }) => {
        await models.Notification.deleteMany({
            school: req.schoolId,
            type: 'assignment_posted',
            'metadata.assignmentId': { $in: itemIds.map(toId) },
            student: { $nin: keepStudentIds }
        });
    };

    /**
     * Undo. No answer is ever deleted: the practice is hidden and the round
     * marked undone. Once students have started the teacher is asked first, and
     * `closeForOthers` then closes it for everyone who has not finished.
     */
    const withdraw = async ({ req, id, closeForOthers = false }) => {
        const cycle = await loadRound({ req, id });
        assertCondition(cycle.sendResult, 409, 'Only practice sent from this window can be undone', {
            code: 'RESPOND_NOT_UNDOABLE'
        });
        if (cycle.status === 'undone') return { undone: true, startedCount: 0 };
        assertCondition(cycle.status === 'open', 409, 'This support round is closed', { code: 'RETEACH_CYCLE_CLOSED' });
        assertCondition(canUndoRound(cycle), 409, 'Help was already given in this round, so it can only be ended', {
            code: 'RESPOND_NOT_UNDOABLE'
        });

        const lesson = savedLesson(cycle);
        if (lesson) {
            const wasUsed = await models.LiveSession.exists({ lessonId: lesson.refId, school: req.schoolId });
            assertCondition(!wasUsed, 409, 'This lesson already has a session', { code: 'RESPOND_LESSON_USED' });
            await models.LiveLesson.deleteOne({ _id: lesson.refId, school: req.schoolId });
            cycle.actions = [];
            await cancelRound({ req, cycle });
            return { undone: true, startedCount: 0 };
        }

        const itemIds = sentItems(cycle);
        const { started, finished } = await loadStudentProgress({ req, itemIds });
        const unfinished = cycle.students.map(toId).filter((studentId) => !finished.includes(studentId));
        if (started.length > 0 && !closeForOthers) {
            return { undone: false, startedCount: started.length, othersCount: unfinished.length };
        }
        if (finished.length === 0) {
            await hideItems({ req, ids: itemIds });
            await removeNotices({ req, itemIds });
            // A check nobody could take must not use up the re-check limit.
            cycle.sendResult = { ...cycle.sendResult, withdrawnItems: itemIds.map(toId) };
            cycle.actions = [];
            await cancelRound({ req, cycle });
            return { undone: true, startedCount: started.length };
        }
        if (unfinished.length > 0) {
            await models.StandardAssignment.updateMany(
                { _id: { $in: itemIds }, school: req.schoolId },
                { $set: { students: finished } }
            );
            await removeNotices({ req, itemIds, keepStudentIds: finished });
            cycle.students = finished;
            await cycle.save();
            await rounds.giveBackStudents({ req, cycle, studentIds: unfinished });
        }
        return { undone: false, startedCount: started.length, closedCount: unfinished.length };
    };

    /** Students who fell behind after the practice was sent join the same round. */
    const addStudents = async ({ req, id, studentIds }) => {
        const before = await loadRound({ req, id });
        const already = new Set(before.students.map(toId));
        const round = await rounds.addStudents({ req, id, studentIds });
        const added = round.studentIds.filter((studentId) => !already.has(studentId));
        const practice = before.actions.find((action) => action.type === 'practice');
        const assignment = added.length > 0 && practice
            ? await models.StandardAssignment.findOne({ _id: practice.refId, school: req.schoolId, isActive: true })
                .select('title dueDate notifyStudents questionWorkflow.status').lean()
            : null;
        if (assignment?.notifyStudents && assignment.questionWorkflow?.status === 'published') {
            notifyStudents({ req, assignment, studentIds: added });
        }
        return { roundId: round.id, addedCount: added.length };
    };

    return {
        getPreview, send, assess, saveLesson, addQuickCheck, withdraw, addStudents, recordInPerson, sendReportQuiz
    };
};

export const respondService = createRespondService();
