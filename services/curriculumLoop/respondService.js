/**
 * "Give practice" in one step. Send creates the practice, the optional quick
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
import { wasSeenInSkillpath } from '../skillpath/seenQuestions.js';
import { reteachCycleService } from './reteachCycleService.js';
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

    /** What the practice of a round already asked. */
    const loadPracticeQuestions = async ({ req, cycle }) => {
        const practice = cycle.actions.find((action) => action.type === 'practice');
        if (!practice) return [];
        const pool = await models.StandardQuestionPool.findOne({ school: req.schoolId, assignment: practice.refId })
            .select('questions.questionText').lean();
        return pool?.questions || [];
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
        const [context, capReached, missedTexts, accounts, openPractice, practised, used, seen] = await Promise.all([
            materials.loadStandardContext({ req, cycle }),
            materials.isCapReached({ req, cycle }),
            materials.loadMissedTexts({ req, cycle, studentIds: ids }),
            models.Student.find({ _id: { $in: ids }, school: req.schoolId, currentClass: classId }).select('user').lean(),
            loadOpenPractice({ req, classId, subjectId, standardId, studentIds: ids }),
            roundId ? loadRound({ req, id: roundId }).then((round) => loadPracticeQuestions({ req, cycle: round })) : [],
            loadUsedInSupport({ req, cycle, type: isLesson ? 'practice' : 'live_lesson' }),
            isLesson ? new Set() : loadSeen({ req, studentIds: ids })
        ]);
        const reusable = await materials.loadReusableQuestions({
            req,
            cycle,
            missedTexts: new Set([...missedTexts, ...practised.map((question) => questionKey(question.questionText))]),
            standardCode: context.standard.code
        });
        const fresh = reusable.filter((question) => !used.has(questionKey(livePrompt(question))));
        const example = isLesson ? fresh.find(canBeExample) || null : null;
        const ready = fresh.filter((question) => question !== example);
        // Questions met in SkillPath are fine to practise again, so they come
        // first; the window keeps the new ones for the quick check.
        const isSeen = (question) => wasSeenInSkillpath(seen, question.questionText);
        const met = ready.filter(isSeen).slice(0, SUPPORT_PACK_DEFAULTS.practiceCount);
        const readyQuestions = [...met, ...ready.filter((question) => !isSeen(question))].slice(0, MAX_SUPPORT_PACK_COUNT * 2);

        return {
            subject: context.subjectName,
            grade: String(context.classDoc.grade ?? ''),
            standardName: context.standard.name || '',
            ...(isLesson ? { example } : {}),
            readyQuestions,
            seenInSkillpath: readyQuestions.filter(isSeen).map((question) => question.questionText),
            defaults: { ...SUPPORT_PACK_DEFAULTS },
            checkLimitReached: capReached,
            students: accounts.map((student) => ({
                id: toId(student._id),
                hasAccount: Boolean(student.user),
                openPracticeSince: openPractice.get(toId(student._id)) || null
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
        'The quick check repeats a practice question',
        { code: 'RESPOND_REPEATED_QUESTION' }
    );

    const loadSeen = async ({ req, studentIds }) => (
        await materials.loadSeenInSkillpath?.({ req, studentIds: uniqueIds(studentIds) })
    ) || new Set();

    // A quick check never asks what a student has already met in SkillPath.
    const assertNewToStudents = async ({ req, studentIds, questions }) => {
        if (questions.length === 0) return;
        const seen = await loadSeen({ req, studentIds });
        const met = questions.filter((question) => wasSeenInSkillpath(seen, question.questionText));
        assertCondition(met.length === 0, 400, 'A student has already met a quick check question in SkillPath', {
            code: 'RESPOND_SEEN_IN_SKILLPATH',
            details: { questions: met.map((question) => question.questionText) }
        });
    };

    const createItem = async ({ req, cycle, teacherId, context, students, questions, sessionType, dueDate = null, title, sendKey, supportLink }) => {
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
            notifyStudents: true,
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

    const recordItem = ({ req, cycle, type, refId, sendResult, refModel = 'StandardAssignment' }) => models.ReteachCycle.updateOne(
        { _id: cycle._id, school: req.schoolId },
        {
            $push: { actions: { type, refModel, refId, createdAt: now() } },
            ...(sendResult ? { $set: { sendResult } } : {})
        }
    );

    const hideItems = ({ req, ids }) => models.StandardAssignment.updateMany(
        { _id: { $in: ids }, school: req.schoolId },
        { $set: { isActive: false } }
    );

    /** The quick check opens for a student once their practice is finished. */
    const createQuickCheck = async ({ req, cycle, practiceId, sendResult, ...item }) => {
        let check = null;
        try {
            check = await createItem({
                req, cycle, ...item, sessionType: 'assessment',
                // Saved with the check, so it is never open before the practice is done.
                supportLink: { reteachCycle: cycle._id, unlockAfter: practiceId }
            });
            const result = { ...sendResult, checkSent: true, checkCount: item.questions.length };
            await recordItem({ req, cycle, type: 'recheck', refId: check._id, sendResult: result });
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
        const [repeated, context, capReached] = await Promise.all([
            answerRepeatedSend({ req, sendKey: body.sendKey }),
            materials.loadStandardContext({ req, cycle: scope }),
            body.check?.length > 0 ? materials.isCapReached({ req, cycle: scope }) : false
        ]);
        if (repeated) return repeated;

        const standardCode = context.standard.code;
        const practice = cleanQuestions(body.practice, { required: true, standardCode });
        const check = cleanQuestions(body.check, { required: false, standardCode });
        assertNewToCheck({ practice, check });
        await assertNewToStudents({ req, studentIds: body.studentIds, questions: check });
        const sessionType = body.sessionType === 'homework' ? 'homework' : 'classwork';
        assertCondition(!capReached, 409, 'The re-check limit for this skill is reached', {
            code: 'REASSESSMENT_CAP_REACHED'
        });
        const teacherId = await materials.resolvePackTeacher({ req, cycle: scope, classDoc: context.classDoc });

        const { round, cycle } = await startRound({ req, classId, subjectId, academicYear, unitKey, standardId, body });
        const item = { teacherId, context, students: round.studentIds };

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
                req, cycle, practiceId: assignment._id, sendResult: result, ...item, questions: check, title: body.checkTitle
            }) || result;
        }
        if (body.notifyStudents !== false) notifyStudents({ req, assignment, studentIds: round.studentIds });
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
        await assertNewToStudents({ req, studentIds, questions });
        const teacherId = await materials.resolvePackTeacher({ req, cycle: scope, classDoc: context.classDoc });

        let assignment = null;
        try {
            assignment = await createItem({
                req, cycle: scope, teacherId, context, students: studentIds, questions,
                sessionType: 'assessment', title: body.title, sendKey: body.sendKey
            });
        } catch (error) {
            assertCondition(error?.code !== 11000, 409, 'This check is already being sent', { code: 'RESPOND_IN_PROGRESS' });
            const halfMade = await models.StandardAssignment.findOne({ school: req.schoolId, sendKey: body.sendKey })
                .select('_id').lean();
            if (halfMade) await discardAssess({ req, id: halfMade._id });
            throw error;
        }
        notifyStudents({ req, assignment, studentIds, typeName: 'Quick check' });
        return { assignmentId: toId(assignment._id), studentCount: studentIds.length };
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
        await assertNewToStudents({ req, studentIds: cycle.students, questions: clean });
        assertCondition(!(await materials.isCapReached({ req, cycle })), 409, 'The re-check limit for this skill is reached', {
            code: 'REASSESSMENT_CAP_REACHED'
        });
        const result = await createQuickCheck({
            req,
            cycle,
            practiceId: practice.refId,
            sendResult: cycle.sendResult || { roundId: toId(cycle._id) },
            teacherId: await materials.resolvePackTeacher({ req, cycle, classDoc: context.classDoc }),
            context,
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
        const recheck = before.actions.find((action) => action.type === 'recheck');
        if (recheck) {
            const pool = await models.StandardQuestionPool.findOne({ school: req.schoolId, assignment: recheck.refId })
                .select('questions.questionText').lean();
            await assertNewToStudents({
                req, studentIds: uniqueIds(studentIds).filter((studentId) => !already.has(studentId)), questions: pool?.questions || []
            });
        }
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

    return { getPreview, send, assess, saveLesson, addQuickCheck, withdraw, addStudents };
};

export const respondService = createRespondService();
