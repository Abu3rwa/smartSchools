/**
 * Homework helper: one photographed page, one session, help per question.
 *
 * Three rules shape this file:
 * 1. The photo lives in memory for one vision call and is never stored.
 * 2. Only scrubbed text is stored or sent again (§2.4): names never reach the
 *    model and never come back into a later prompt.
 * 3. Credits follow the tutor pattern: charged before the AI call and refunded
 *    in full on every failure path.
 */
import mongoose from 'mongoose';

import HomeworkHelpSession from '../models/HomeworkHelpSession.js';
import HomeworkHelperPreference from '../models/HomeworkHelperPreference.js';
import TutorClassAccess from '../models/TutorClassAccess.js';
import Subject from '../models/Subject.js';
import Class from '../models/Class.js';
import Teacher from '../models/Teacher.js';
import Student from '../models/Student.js';
import User from '../models/User.js';
import Notification from '../models/Notification.js';

import { connectAi } from '../utils/connectAi.js';
import logger from '../utils/logger.js';
import { getSchoolDayRange } from '../utils/schoolTimezone.js';
import { recordUsage } from './aiCreditService.js';
import { classRoster } from './voiceTutorPrivacy.js';
import { inspectGeneratedText, scrubForPrompt, stripFlaggedFormulas } from './aiPromptSafety.js';
import {
    HOMEWORK_MAX_MESSAGES,
    HOMEWORK_MESSAGE_CHARS,
    HOMEWORK_IMAGE_MAX_BYTES,
    HOMEWORK_IMAGE_TYPES,
    HOMEWORK_LANGUAGES,
    HOMEWORK_TURN_COST,
    HOMEWORK_UNSUPPORTED_SUBJECTS,
    allowedHomeworkModes,
    buildHomeworkReadPrompt,
    buildHomeworkTurnPrompt,
    matchesSafeguarding,
    nextProblemStatus,
    parseHomeworkReadReply,
    readExplainReply,
    readGuideReply,
    summarizeHomeworkSession
} from './homeworkHelperCore.js';
import { HOMEWORK_PROMPT_VERSIONS, HOMEWORK_EXPLAIN_CONSENT_VERSION } from './homeworkPromptVersions.js';
import { getParentLinkedStudentById } from './parentDashboardService.js';
import {
    TUTOR_AI,
    assertStudentCanAsk,
    claimCredit,
    ensureWallet,
    getClassAccess,
    getTutorSettings,
    pickLessons,
    refundCredit,
    standardsForGrade,
    studentInClasses,
    studentLanguageLevel,
    studentScope,
    studentsForStaff,
    teacherClassIds,
    walletShape
} from './tutorService.js';
import { MAX_TRIES_BEFORE_ANSWER, countVoiceTries } from './tutorCore.js';
import { buildTutorSource } from './tutorSourceCore.js';
import { getReviewLesson, listReviewLessons, liveLessonsOn } from './liveLessonService.js';
import { checkHomeworkImage } from './imageHeader.js';

const SAFETY_REPLY = 'It sounds like something is hard right now. Please talk to a parent or a teacher you trust today. You are not in trouble.';
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const READ_MAX_TOKENS = 2500;
const TURN_MAX_TOKENS = 700;

const fail = (statusCode, code, message, extra = {}) => Object.assign(new Error(message), { statusCode, code, expose: true, ...extra });
const badRequest = (message, code = 'HOMEWORK_BAD_REQUEST') => fail(400, code, message);

/** §13.13: the platform switch is read first in every function. */
export const homeworkPlatformOn = () => String(process.env.HOMEWORK_HELPER || '').toLowerCase() === 'on';
const assertPlatformOn = () => {
    if (!homeworkPlatformOn()) {
        throw fail(503, 'HOMEWORK_DISABLED_PLATFORM', 'The homework helper is not available right now.');
    }
};

const lockMs = () => Math.max(90_000, (Number(process.env.OPENAI_TIMEOUT_MS) || 120_000) + 10_000);
const isUuid = (value) => UUID_V4.test(String(value || ''));
const objectId = (value) => (mongoose.isValidObjectId(value) ? new mongoose.Types.ObjectId(String(value)) : null);
const displayNameOf = (student) => [student?.firstName, student?.lastName].map((part) => String(part || '').trim()).filter(Boolean).join(' ');

const dayStart = (settings) => getSchoolDayRange(new Date(), settings.timezone).start;
const dayKey = (settings) => getSchoolDayRange(new Date(), settings.timezone).key;

// Storage keeps the privacy token; the child always reads "you".
const displayText = (value, label = 'you') => String(value || '').replace(/\{\{\s*student\s*\}\}/gi, label);

const sourceShape = (source) => (source?.kind === 'lesson'
    ? {
        kind: 'lesson',
        title: source.title || '',
        subjectName: source.subjectName || '',
        chars: Number(source.chars) || 0,
        truncated: source.truncated === true,
        slideCount: Number(source.slideCount) || 0,
        questionCount: Number(source.questionCount) || 0
    }
    : null);

const shapeSession = (session, { withMessages = true, studentLabel = 'you' } = {}) => ({
    id: String(session._id || session.id || ''),
    subject: session.subject ? String(session.subject) : null,
    subjectGuess: session.subjectGuess || 'other',
    language: session.language || 'en',
    languageLevel: session.languageLevel || 'on_level',
    source: sourceShape(session.source),
    grade: session.grade,
    status: session.status || 'active',
    createdAt: session.createdAt || null,
    lastMessageAt: session.lastMessageAt || null,
    creditsSpent: Number(session.creditsSpent) || 0,
    safetyFlagCount: Number(session.safetyFlagCount) || 0,
    problems: (session.problems || []).map((problem) => ({
        index: problem.index,
        label: problem.label || '',
        text: displayText(problem.text, studentLabel),
        status: problem.status || 'open',
        maxTriesReached: problem.maxTriesReached === true
    })),
    messages: withMessages
        ? (session.messages || []).map((message) => ({
            id: String(message._id || ''),
            role: message.role,
            problemIndex: message.problemIndex,
            mode: message.mode,
            text: displayText(message.text, studentLabel),
            stage: message.stage || null,
            verdict: message.verdict || null,
            safetyFlag: message.safetyFlag || null,
            at: message.at
        }))
        : []
});

const modesFor = async ({ schoolId, student, settings, classId = null }) => {
    const [preference, classAccess] = await Promise.all([
        HomeworkHelperPreference.findOne({ school: schoolId, student: student._id }).lean(),
        getClassAccess(schoolId, classId || student.currentClass)
    ]);
    return { ...allowedHomeworkModes({ settings, preference, classAccess }), preference };
};

const resolveLanguage = async ({ schoolId, student, language, uiLanguage }) => {
    const chosen = String(language || '').toLowerCase();
    if (HOMEWORK_LANGUAGES.includes(chosen)) return chosen;
    const preference = await HomeworkHelperPreference.findOne({ school: schoolId, student: student._id }).select('defaultLanguage').lean();
    return preference?.defaultLanguage || (String(uiLanguage).slice(0, 2) === 'ar' ? 'ar' : 'en');
};

/* ------------------------------------------------------------------ */
/* Staff notifications (D7, §2.5)                                      */
/* ------------------------------------------------------------------ */

const classStaffUsers = async ({ schoolId, classId }) => {
    if (!classId) return [];
    const classDoc = await Class.findOne({ school: schoolId, _id: classId }).select('classTeacher subjects.teacher').lean();
    const teacherIds = [classDoc?.classTeacher, ...(classDoc?.subjects || []).map((entry) => entry.teacher)].filter(Boolean);
    const teachers = teacherIds.length
        ? await Teacher.find({ school: schoolId, _id: { $in: teacherIds } }).select('user').lean()
        : [];
    return teachers.map((teacher) => teacher.user).filter(Boolean);
};

const schoolAdmins = async (schoolId) => User.find({
    school: schoolId,
    isActive: true,
    $or: [{ role: 'admin' }, { roles: 'admin' }]
}).select('_id').lean();

const staffRecipients = async ({ schoolId, classId }) => {
    const [admins, teachers] = await Promise.all([
        schoolAdmins(schoolId),
        classStaffUsers({ schoolId, classId })
    ]);
    const ids = new Set([...admins, ...teachers.map((id) => ({ _id: id }))].map((row) => String(row._id)));
    if (!ids.size) return [];
    return User.find({ school: schoolId, isActive: true, _id: { $in: [...ids] } }).select('_id email').lean();
};

/** In-app only, and the row never contains what the child wrote. */
const notifyStaff = async ({ schoolId, classId, subject, message, metadata }) => {
    try {
        const users = await staffRecipients({ schoolId, classId });
        for (const user of users) {
            if (!user?.email) continue;
            await Notification.create({
                school: schoolId,
                recipient: user._id,
                recipientEmail: user.email,
                type: 'custom',
                subject,
                message,
                channels: ['push'],
                status: 'pending',
                metadata
            });
        }
    } catch (error) {
        logger.warn('homework_notification_failed', { schoolId: String(schoolId), error: error?.message });
    }
};

/** One notice per school per day, sent when the ceiling is first reached. */
const notifySchoolLimit = async ({ schoolId, day, count }) => {
    try {
        const already = await Notification.findOne({
            school: schoolId,
            recipient: { $ne: null },
            'metadata.kind': 'homework_school_limit',
            'metadata.day': day
        }).select('_id').lean();
        if (already) return;
        await notifyStaff({
            schoolId,
            classId: null,
            subject: 'Homework helper daily limit reached',
            message: 'The homework helper reached today\'s school limit. New photo reads are paused until tomorrow.',
            metadata: { kind: 'homework_school_limit', day, count }
        });
    } catch (error) {
        logger.warn('homework_school_limit_notify_failed', { schoolId: String(schoolId), error: error?.message });
    }
};

/* ------------------------------------------------------------------ */
/* Student home and reads                                              */
/* ------------------------------------------------------------------ */

// Lesson reviews are not photo reads, so they never use up a child's daily photos.
const countToday = async ({ schoolId, student, settings }) => HomeworkHelpSession.countDocuments({
    school: schoolId,
    student: student._id,
    source: null,
    createdAt: { $gte: dayStart(settings) }
});

export const getHomeworkHome = async ({ schoolId, student, uiLanguage = 'en' }) => {
    assertPlatformOn();
    const settings = await getTutorSettings(schoolId);
    const wallet = await ensureWallet({ schoolId, student });
    const { allowed, explainBlockedUntil, explainReason, preference } = await modesFor({ schoolId, student, settings });
    const used = settings.homeworkEnabled ? await countToday({ schoolId, student, settings }) : 0;
    const recent = settings.homeworkEnabled
        ? await HomeworkHelpSession.find({ school: schoolId, student: student._id })
            .sort({ createdAt: -1 })
            .limit(10)
            .select('-messages')
            .lean()
        : [];
    return {
        enabled: settings.homeworkEnabled === true,
        lessonsEnabled: settings.homeworkEnabled === true && liveLessonsOn(),
        allowedModes: allowed,
        explainBlockedUntil,
        explainReason,
        readCost: settings.homeworkReadCost,
        language: preference?.defaultLanguage || (String(uiLanguage).slice(0, 2) === 'ar' ? 'ar' : 'en'),
        uploadsLeftToday: Math.max(0, settings.homeworkDailyUploadLimit - used),
        uploadLimit: settings.homeworkDailyUploadLimit,
        balance: walletShape(wallet),
        recent: recent.map(summarizeHomeworkSession)
    };
};

const ownSession = async ({ schoolId, student, sessionId }) => {
    const id = objectId(sessionId);
    if (!id) throw fail(404, 'HOMEWORK_NOT_FOUND', 'This homework session was not found.');
    const session = await HomeworkHelpSession.findOne({ _id: id, school: schoolId, student: student._id }).lean();
    if (!session) throw fail(404, 'HOMEWORK_NOT_FOUND', 'This homework session was not found.');
    return session;
};

export const listMyHomeworkSessions = async ({ schoolId, student, limit = 20 }) => {
    assertPlatformOn();
    const rows = await HomeworkHelpSession.find({ school: schoolId, student: student._id })
        .sort({ createdAt: -1 })
        .limit(Math.min(50, Math.max(1, Number(limit) || 20)))
        .select('-messages')
        .lean();
    return rows.map(summarizeHomeworkSession);
};

export const getMyHomeworkSession = async ({ schoolId, student, sessionId }) => {
    assertPlatformOn();
    const session = await ownSession({ schoolId, student, sessionId });
    const settings = await getTutorSettings(schoolId);
    const { allowed, explainBlockedUntil, explainReason } = await modesFor({ schoolId, student, settings });
    const wallet = await ensureWallet({ schoolId, student });
    return {
        session: shapeSession(session),
        allowedModes: allowed,
        explainBlockedUntil,
        explainReason,
        readCost: settings.homeworkReadCost,
        balance: walletShape(wallet)
    };
};

/* ------------------------------------------------------------------ */
/* Parent reads (§6.4, D5)                                             */
/* ------------------------------------------------------------------ */

const linkedChild = async ({ schoolId, parentUser, childId }) => {
    const child = await getParentLinkedStudentById({ schoolId, parentUser, childId });
    if (!child) throw fail(404, 'HOMEWORK_NOT_FOUND', 'Child not found.');
    return child;
};

const preferenceShape = (preference) => ({
    allowedModes: Array.isArray(preference?.allowedModes) && preference.allowedModes.length
        ? preference.allowedModes
        : ['guide'],
    defaultLanguage: preference?.defaultLanguage || null,
    explainConsentAt: preference?.explainConsentAt || null,
    explainConsentVersion: preference?.explainConsentVersion || ''
});

const effectiveModes = async ({ schoolId, childId, studentClass }) => {
    const [settings, preference, classAccess] = await Promise.all([
        getTutorSettings(schoolId),
        HomeworkHelperPreference.findOne({ school: schoolId, student: childId }).lean(),
        getClassAccess(schoolId, studentClass)
    ]);
    const modes = allowedHomeworkModes({ settings, preference, classAccess });
    return {
        enabled: settings.homeworkEnabled === true,
        schoolExplainAllowed: settings.homeworkExplainAllowed === true,
        allowedModes: modes.allowed,
        explainBlockedUntil: modes.explainBlockedUntil,
        explainReason: modes.explainReason,
        preference: preferenceShape(preference)
    };
};

export const setChildHomeworkPreference = async ({
    schoolId,
    parentUser,
    childId,
    allowedModes,
    defaultLanguage
}) => {
    assertPlatformOn();
    const child = await linkedChild({ schoolId, parentUser, childId });
    const classId = child.currentClass?._id || child.currentClass || null;

    if (!Array.isArray(allowedModes)) {
        throw badRequest('Choose whether full answers are allowed.');
    }
    const modes = ['guide', ...(allowedModes.includes('explain') ? ['explain'] : [])];
    const unknown = allowedModes.filter((mode) => !modes.includes(mode));
    if (unknown.length) throw badRequest('That help mode is not available.');

    const language = defaultLanguage === null || defaultLanguage === undefined || defaultLanguage === ''
        ? null
        : String(defaultLanguage);
    if (language !== null && !HOMEWORK_LANGUAGES.includes(language)) {
        throw badRequest('Pick a language for replies.');
    }

    const existing = await HomeworkHelperPreference.findOne({ school: schoolId, student: child._id }).lean();
    const explainOn = modes.includes('explain');
    const consentAt = explainOn
        ? (existing?.explainConsentAt || new Date())
        : (existing?.explainConsentAt || null);
    const consentVersion = consentAt ? HOMEWORK_EXPLAIN_CONSENT_VERSION : '';
    const entry = {
        allowedModes: modes,
        defaultLanguage: language,
        consentVersion,
        by: parentUser._id,
        at: new Date()
    };
    const update = {
        $set: {
            allowedModes: modes,
            defaultLanguage: language,
            updatedBy: parentUser._id,
            explainConsentAt: consentAt,
            explainConsentVersion: consentVersion
        },
        $setOnInsert: { school: schoolId, student: child._id },
        $push: { history: entry }
    };
    try {
        await HomeworkHelperPreference.findOneAndUpdate(
            { school: schoolId, student: child._id },
            update,
            { new: true, upsert: true, setDefaultsOnInsert: true }
        ).lean();
    } catch (error) {
        // Two saves at once can race the unique index; the retry updates the row the other one made.
        if (error?.code !== 11000) throw error;
        await HomeworkHelperPreference.findOneAndUpdate(
            { school: schoolId, student: child._id },
            { $set: update.$set, $push: update.$push },
            { new: true }
        ).lean();
    }

    return effectiveModes({ schoolId, childId: child._id, studentClass: classId });
};

export const listChildHomework = async ({ schoolId, parentUser, childId, limit = 20 }) => {
    assertPlatformOn();
    const child = await linkedChild({ schoolId, parentUser, childId });
    const classId = child.currentClass?._id || child.currentClass || null;
    const [modes, sessions] = await Promise.all([
        effectiveModes({ schoolId, childId: child._id, studentClass: classId }),
        HomeworkHelpSession.find({ school: schoolId, student: child._id })
            .sort({ createdAt: -1 })
            .limit(Math.min(50, Math.max(1, Number(limit) || 20)))
            .select('-messages')
            .lean()
    ]);
    return {
        childId: String(child._id),
        childName: displayNameOf(child),
        ...modes,
        sessions: sessions.map(summarizeHomeworkSession)
    };
};

export const getChildHomeworkSession = async ({ schoolId, parentUser, childId, sessionId }) => {
    assertPlatformOn();
    const child = await linkedChild({ schoolId, parentUser, childId });
    const id = objectId(sessionId);
    const session = id
        ? await HomeworkHelpSession.findOne({ _id: id, school: schoolId, student: child._id }).lean()
        : null;
    if (!session) throw fail(404, 'HOMEWORK_NOT_FOUND', 'This homework session was not found.');
    const studentLabel = displayNameOf(child) || 'your child';
    return {
        childId: String(child._id),
        session: shapeSession(session, { studentLabel })
    };
};

/* ------------------------------------------------------------------ */
/* Teacher and admin reads (S5)                                        */
/* ------------------------------------------------------------------ */

const staffFlags = (messages = []) => [...new Set(
    messages.map((message) => message.safetyFlag).filter(Boolean)
)];

const staffSessionRow = (session, { studentName = '', className = '' } = {}) => {
    const messages = Array.isArray(session.messages) ? session.messages : [];
    return {
        ...summarizeHomeworkSession(session),
        studentId: String(session.student || ''),
        studentName,
        className,
        status: session.status || 'active',
        lastMessageAt: session.lastMessageAt || null,
        purgedAt: session.purgedAt || null,
        safetyFlagCount: Number(session.safetyFlagCount) || 0,
        safetyFlags: staffFlags(messages),
        modesUsed: [...new Set(messages.map((message) => message.mode).filter(Boolean))]
    };
};

/**
 * The same classes and students rule as the tutor conversations tab, so a
 * teacher can never read a homework session for a student outside their classes.
 */
export const listHomeworkForStaff = async ({
    schoolId,
    user,
    isAdmin = false,
    classId = null,
    studentId = null,
    limit = 50
}) => {
    assertPlatformOn();
    const classIds = await teacherClassIds({ schoolId, user, isAdmin });
    if (!classIds.length) return { students: [], sessions: [] };

    const [classes, students] = await Promise.all([
        Class.find({ school: schoolId, _id: { $in: classIds } }).select('name').lean(),
        studentsForStaff({ schoolId, classIds, classId, studentId })
    ]);
    const classNameById = new Map(classes.map((row) => [String(row._id), row.name]));
    const studentById = new Map(students.map((row) => [String(row._id), row]));

    const sessions = students.length
        ? await HomeworkHelpSession.find({
            school: schoolId,
            student: { $in: students.map((row) => row._id) },
            ...(classId ? { class: classId } : {})
        })
            .sort({ createdAt: -1 })
            .limit(Math.min(100, Math.max(1, Number(limit) || 50)))
            // The list needs the modes and flags, never the message text.
            .select('student class createdAt subjectGuess subject source.kind source.title language problems.index problems.label problems.status problems.maxTriesReached messages.mode messages.safetyFlag creditsSpent status lastMessageAt safetyFlagCount')
            .lean()
        : [];

    return {
        students: students.map((row) => ({
            id: String(row._id),
            name: displayNameOf(row),
            classId: String(row.currentClass || ''),
            className: classNameById.get(String(row.currentClass)) || ''
        })),
        sessions: sessions.map((session) => {
            const student = studentById.get(String(session.student));
            return staffSessionRow(session, {
                studentName: displayNameOf(student),
                className: classNameById.get(String(session.class || student?.currentClass)) || ''
            });
        })
    };
};

export const getHomeworkForStaffSession = async ({ schoolId, user, isAdmin = false, sessionId }) => {
    assertPlatformOn();
    const id = objectId(sessionId);
    const session = id
        ? await HomeworkHelpSession.findOne({ _id: id, school: schoolId }).lean()
        : null;
    if (!session) throw fail(404, 'HOMEWORK_NOT_FOUND', 'This homework session was not found.');

    const student = await Student.findOne({ school: schoolId, _id: session.student })
        .select('firstName lastName currentClass enrolledClasses')
        .lean();
    if (!isAdmin) {
        const classIds = await teacherClassIds({ schoolId, user });
        if (!studentInClasses(student, classIds)) {
            throw fail(403, 'TUTOR_HOMEWORK_OUT_OF_SCOPE', 'This homework session belongs to a student outside your classes.');
        }
    }

    const classDoc = await Class.findOne({ school: schoolId, _id: session.class || student?.currentClass })
        .select('name')
        .lean();
    const studentName = displayNameOf(student);
    const messages = Array.isArray(session.messages) ? session.messages : [];
    return {
        student: {
            id: String(session.student),
            name: studentName,
            classId: String(student?.currentClass || ''),
            className: classDoc?.name || ''
        },
        session: {
            ...shapeSession(session, { studentLabel: studentName || 'the student' }),
            status: session.status || 'active',
            purgedAt: session.purgedAt || null,
            safetyFlagCount: Number(session.safetyFlagCount) || 0,
            safetyFlags: staffFlags(messages),
            modesUsed: [...new Set(messages.map((message) => message.mode).filter(Boolean))]
        }
    };
};

/* ------------------------------------------------------------------ */
/* Class exam pause (§13.5)                                            */
/* ------------------------------------------------------------------ */

const EXPLAIN_BLOCK_MAX_DAYS = 30;

export const setHomeworkExplainBlock = async ({ schoolId, user, classId, until }) => {
    assertPlatformOn();
    const id = objectId(classId);
    if (!id) throw fail(404, 'HOMEWORK_NOT_FOUND', 'Class not found.');
    const isAdmin = ['admin', 'super_admin'].includes(String(user?.role || ''));
    const classIds = await teacherClassIds({ schoolId, user, isAdmin });
    if (!classIds.some((row) => String(row) === String(id))) {
        throw fail(403, 'TUTOR_CLASS_OUT_OF_SCOPE', 'This class is not one of your classes.');
    }

    let blockedUntil = null;
    if (until !== null && until !== undefined && String(until).trim() !== '') {
        const date = new Date(until);
        if (Number.isNaN(date.getTime())) throw badRequest('Pick a valid date.');
        if (date.getTime() > Date.now() + EXPLAIN_BLOCK_MAX_DAYS * 24 * 60 * 60 * 1000) {
            throw badRequest(`A pause can last at most ${EXPLAIN_BLOCK_MAX_DAYS} days.`);
        }
        blockedUntil = date;
    }

    const row = await TutorClassAccess.findOneAndUpdate(
        { school: schoolId, class: id },
        {
            $set: { homeworkExplainBlockedUntil: blockedUntil, updatedBy: user._id },
            $setOnInsert: { school: schoolId, class: id }
        },
        { new: true, upsert: true, setDefaultsOnInsert: true }
    ).lean();
    logger.info('homework_explain_block_set', {
        schoolId: String(schoolId),
        classId: String(id),
        until: blockedUntil ? blockedUntil.toISOString() : null
    });
    return {
        classId: String(id),
        homeworkExplainBlockedUntil: row?.homeworkExplainBlockedUntil || null
    };
};

/* ------------------------------------------------------------------ */
/* Reading a photo                                                     */
/* ------------------------------------------------------------------ */

const validateUpload = (file) => {
    if (!file?.buffer?.length) {
        throw badRequest('Choose a photo of your homework first.', 'HOMEWORK_BAD_IMAGE');
    }
    if (file.size > HOMEWORK_IMAGE_MAX_BYTES) {
        throw badRequest('Use a JPG, PNG or WebP photo under 6 MB.', 'HOMEWORK_BAD_IMAGE');
    }
    if (!HOMEWORK_IMAGE_TYPES.includes(String(file.mimetype || '').toLowerCase())) {
        throw badRequest('Use a JPG, PNG or WebP photo under 6 MB.', 'HOMEWORK_BAD_IMAGE');
    }
    const checked = checkHomeworkImage(file.buffer, file.mimetype);
    if (!checked.ok) {
        const message = checked.reason === 'exif'
            ? 'Use the crop step in the app before sending your photo.'
            : 'Use a JPG, PNG or WebP photo under 6 MB.';
        throw fail(400, 'HOMEWORK_BAD_IMAGE', message, { reason: checked.reason || 'unreadable' });
    }
};

const refundAndDelete = async ({ schoolId, student, session, amount, reason }) => {
    await refundCredit({ schoolId, student, homeworkId: session._id, amount, note: `Homework read failed (${reason})` });
    await HomeworkHelpSession.deleteOne({ _id: session._id, school: schoolId, student: student._id });
    logger.warn('homework_refund', {
        schoolId: String(schoolId),
        sessionId: String(session._id),
        amount,
        reason
    });
};

export const startHomeworkSession = async ({
    schoolId,
    student,
    file = null,
    subjectId = null,
    language = '',
    uiLanguage = 'en',
    uploadRequestId = ''
}) => {
    assertPlatformOn();
    if (!isUuid(uploadRequestId)) {
        throw badRequest('This upload is missing its request id. Refresh the page and try again.');
    }

    // A retried upload is free: the unique index guarantees one session per id.
    const existing = await HomeworkHelpSession.findOne({ school: schoolId, student: student._id, uploadRequestId }).lean();
    if (existing) {
        const settings = await getTutorSettings(schoolId);
        const { allowed, explainBlockedUntil, explainReason } = await modesFor({ schoolId, student, settings });
        const wallet = await ensureWallet({ schoolId, student });
        return {
            session: shapeSession(existing),
            allowedModes: allowed,
            explainBlockedUntil,
            explainReason,
            readCost: settings.homeworkReadCost,
            balance: walletShape(wallet),
            duplicate: true
        };
    }

    const settings = await getTutorSettings(schoolId);
    if (!settings.homeworkEnabled) {
        throw fail(403, 'HOMEWORK_OFF', 'The homework helper is not turned on for your school.');
    }
    const wallet = await ensureWallet({ schoolId, student });
    await assertStudentCanAsk({ schoolId, student, settings, wallet, checkCredits: false, homework: true });

    const readCost = settings.homeworkReadCost;
    if ((Number(wallet?.credits) || 0) < readCost) {
        throw fail(402, 'TUTOR_NO_CREDIT', `You need ${readCost} questions to read a homework photo.`);
    }

    validateUpload(file);

    const usedToday = await countToday({ schoolId, student, settings });
    if (usedToday >= settings.homeworkDailyUploadLimit) {
        throw fail(429, 'HOMEWORK_DAILY_LIMIT', 'You have used today\'s photos. Try again tomorrow.', { retryAfter: 3600 });
    }
    const schoolReadsToday = await HomeworkHelpSession.countDocuments({ school: schoolId, source: null, createdAt: { $gte: dayStart(settings) } });
    if (schoolReadsToday >= settings.homeworkSchoolDailyReadLimit) {
        logger.warn('homework_school_limit_hit', { schoolId: String(schoolId), count: schoolReadsToday });
        await notifySchoolLimit({ schoolId, day: dayKey(settings), count: schoolReadsToday });
        throw fail(429, 'HOMEWORK_SCHOOL_LIMIT', 'The homework helper is busy today. Try again tomorrow.', { retryAfter: 3600 });
    }

    const { grade, classDoc } = await studentScope({ schoolId, student });

    let subject = null;
    if (subjectId) {
        subject = objectId(subjectId);
        const subjectDoc = subject
            ? await Subject.findOne({ _id: subject, school: schoolId }).select('name').lean()
            : null;
        if (!subjectDoc) throw fail(404, 'TUTOR_SUBJECT_NOT_FOUND', 'Subject not found.');
    }

    const chosenLanguage = await resolveLanguage({ schoolId, student, language, uiLanguage });
    const languageLevel = await studentLanguageLevel({ schoolId, student, grade });

    let session;
    try {
        session = await HomeworkHelpSession.create({
            school: schoolId,
            student: student._id,
            class: classDoc?._id || null,
            subject,
            grade,
            academicYear: classDoc?.academicYear || student.academicYear || '',
            language: chosenLanguage,
            languageLevel,
            problems: [],
            messages: [],
            creditsSpent: 0,
            status: 'active',
            lastMessageAt: new Date(),
            uploadRequestId
        });
    } catch (error) {
        if (error?.code === 11000) {
            const raced = await HomeworkHelpSession.findOne({ school: schoolId, student: student._id, uploadRequestId }).lean();
            if (raced) {
                const modes = await modesFor({ schoolId, student, settings });
                const after = await ensureWallet({ schoolId, student });
                return {
                    session: shapeSession(raced),
                    allowedModes: modes.allowed,
                    explainBlockedUntil: modes.explainBlockedUntil,
                    explainReason: modes.explainReason,
                    readCost,
                    balance: walletShape(after),
                    duplicate: true
                };
            }
        }
        throw error;
    }

    // S-D4: chat and photo sources charge TutorWallet question credits.
    const charged = await claimCredit({
        schoolId,
        student,
        homeworkId: session._id,
        amount: readCost,
        note: 'Homework read'
    });
    if (!charged) {
        await HomeworkHelpSession.deleteOne({ _id: session._id });
        throw fail(402, 'TUTOR_NO_CREDIT', `You need ${readCost} questions to read a homework photo.`);
    }

    const started = Date.now();
    let reply;
    try {
        reply = await connectAi(buildHomeworkReadPrompt(), {
            ...TUTOR_AI,
            image: { mimeType: file.mimetype, data: file.buffer.toString('base64') },
            json: true,
            maxTokens: READ_MAX_TOKENS
        });
    } catch (error) {
        await refundAndDelete({ schoolId, student, session, amount: readCost, reason: 'ai_failed' });
        logger.warn('homework_read_failed', { schoolId: String(schoolId), sessionId: String(session._id), ms: Date.now() - started, error: error?.message });
        throw fail(502, 'HOMEWORK_AI_FAILED', 'The helper could not read this photo just now. Your questions were returned.');
    }

    const parsed = parseHomeworkReadReply(reply?.text);
    if (!parsed.readable) {
        await refundAndDelete({ schoolId, student, session, amount: readCost, reason: 'unreadable' });
        logger.warn('homework_read_unreadable', { schoolId: String(schoolId), sessionId: String(session._id), ms: Date.now() - started, model: String(reply?.modelName || '') });
        throw fail(422, 'HOMEWORK_UNREADABLE', 'We couldn\'t read this photo. Take a clear, straight photo in good light. Your questions were returned.');
    }
    if (HOMEWORK_UNSUPPORTED_SUBJECTS.includes(parsed.subjectGuess)) {
        await refundAndDelete({ schoolId, student, session, amount: readCost, reason: 'unsupported_subject' });
        logger.warn('homework_read_unsupported', { schoolId: String(schoolId), sessionId: String(session._id), subjectGuess: parsed.subjectGuess });
        throw fail(422, 'HOMEWORK_SUBJECT_UNSUPPORTED', 'The homework helper can\'t help with this subject. Your questions were returned.');
    }

    const roster = await classRoster({ schoolId, classId: classDoc?._id });
    const name = displayNameOf(student);
    const problems = parsed.problems.map((problem) => ({
        index: problem.index,
        label: problem.label,
        text: scrubForPrompt(problem.text, { name, roster }),
        status: 'open',
        maxTriesReached: false
    }));

    session.problems = problems;
    session.subjectGuess = parsed.subjectGuess;
    session.creditsSpent = readCost;
    session.readPromptVersion = HOMEWORK_PROMPT_VERSIONS.read;
    session.readModel = String(reply?.modelName || '');
    session.lastMessageAt = new Date();
    await session.save();

    await recordUsage({
        schoolId,
        userId: student.user,
        reply,
        feature: 'tutor-homework-read',
        refs: { student: student._id, homework: session._id },
        billable: false
    });

    logger.info('homework_read_ok', {
        schoolId: String(schoolId),
        sessionId: String(session._id),
        ms: Date.now() - started,
        tokens: Number(reply?.totalTokenCount) || 0,
        model: String(reply?.modelName || ''),
        promptVersion: HOMEWORK_PROMPT_VERSIONS.read,
        problemCount: problems.length
    });

    const modes = await modesFor({ schoolId, student, settings });
    const after = await ensureWallet({ schoolId, student });
    return {
        session: shapeSession(session.toObject()),
        allowedModes: modes.allowed,
        explainBlockedUntil: modes.explainBlockedUntil,
        explainReason: modes.explainReason,
        readCost,
        balance: walletShape(after)
    };
};

/* ------------------------------------------------------------------ */
/* Lessons to review (S4)                                              */
/* ------------------------------------------------------------------ */

export const listLessonReviews = async ({ schoolId, student }) => {
    assertPlatformOn();
    if (!liveLessonsOn()) return { enabled: false, lessons: [] };
    const lessons = await listReviewLessons({ schoolId, user: { _id: student.user } });
    return { enabled: true, lessons };
};

/**
 * Opening a lesson review runs no AI call and charges nothing: the lesson's
 * student-visible words simply become the source of the chat.
 */
export const startLessonReviewSession = async ({
    schoolId,
    student,
    liveSessionId = '',
    language = '',
    uiLanguage = 'en'
}) => {
    assertPlatformOn();
    const settings = await getTutorSettings(schoolId);
    if (!settings.homeworkEnabled) {
        throw fail(403, 'HOMEWORK_OFF', 'The homework helper is not turned on for your school.');
    }
    const wallet = await ensureWallet({ schoolId, student });
    await assertStudentCanAsk({ schoolId, student, settings, wallet, checkCredits: false, homework: true });

    const lesson = await getReviewLesson({ schoolId, user: { _id: student.user }, sessionId: liveSessionId });
    if (!String(lesson.text || '').trim()) {
        throw badRequest('This lesson has no words to review.');
    }

    const existing = await HomeworkHelpSession.findOne({
        school: schoolId,
        student: student._id,
        status: 'active',
        'source.origin': lesson.origin
    }).sort({ createdAt: -1 }).lean();
    if (existing) {
        const modes = await modesFor({ schoolId, student, settings, classId: lesson.classId });
        const after = await ensureWallet({ schoolId, student });
        return {
            session: shapeSession(existing),
            allowedModes: modes.allowed,
            explainBlockedUntil: modes.explainBlockedUntil,
            explainReason: modes.explainReason,
            readCost: 0,
            balance: walletShape(after),
            duplicate: true
        };
    }

    const [classDoc, roster] = await Promise.all([
        Class.findOne({ _id: lesson.classId, school: schoolId }).select('name grade academicYear').lean(),
        classRoster({ schoolId, classId: lesson.classId })
    ]);
    const grade = Number(classDoc?.grade) || (await studentScope({ schoolId, student })).grade;
    const source = buildTutorSource({
        kind: 'lesson',
        text: lesson.text,
        origin: lesson.origin,
        name: displayNameOf(student),
        roster
    });

    const session = await HomeworkHelpSession.create({
        school: schoolId,
        student: student._id,
        class: lesson.classId,
        subject: null,
        grade,
        academicYear: classDoc?.academicYear || student.academicYear || '',
        language: await resolveLanguage({ schoolId, student, language, uiLanguage }),
        languageLevel: await studentLanguageLevel({ schoolId, student, grade }),
        source: {
            kind: 'lesson',
            origin: source.origin || '',
            title: lesson.title,
            subjectName: lesson.subjectName,
            text: source.text,
            chars: source.chars,
            originalChars: source.originalChars,
            truncated: source.truncated,
            slideCount: lesson.slideCount,
            questionCount: lesson.questionCount
        },
        problems: [{
            index: 0,
            label: '',
            text: lesson.title || 'Lesson review',
            status: 'open',
            maxTriesReached: false
        }],
        messages: [],
        creditsSpent: 0,
        status: 'active',
        lastMessageAt: new Date(),
        uploadRequestId: `lesson:${lesson.origin}:${new mongoose.Types.ObjectId().toString()}`
    });

    logger.info('homework_lesson_review_started', {
        schoolId: String(schoolId),
        sessionId: String(session._id),
        lessonId: lesson.origin,
        chars: source.chars,
        truncated: source.truncated
    });

    const modes = await modesFor({ schoolId, student, settings, classId: lesson.classId });
    const after = await ensureWallet({ schoolId, student });
    return {
        session: shapeSession(session.toObject()),
        allowedModes: modes.allowed,
        explainBlockedUntil: modes.explainBlockedUntil,
        explainReason: modes.explainReason,
        readCost: 0,
        balance: walletShape(after)
    };
};

/* ------------------------------------------------------------------ */
/* One turn of help                                                    */
/* ------------------------------------------------------------------ */

const problemHistory = (session, index) => (session.messages || [])
    .filter((message) => Number(message.problemIndex) === index)
    .map((message) => ({
        role: message.role,
        text: message.text,
        stage: message.stage || null,
        verdict: message.verdict || null,
        requestId: message.requestId || null
    }));

const duplicateTurn = (session, requestId) => {
    const stored = (session.messages || []).find((message) => message.role === 'tutor' && message.requestId === requestId);
    if (!stored) return null;
    return {
        reply: displayText(stored.text),
        stage: stored.stage || null,
        verdict: stored.verdict || null,
        problemIndex: stored.problemIndex,
        duplicate: true
    };
};

const takeTurnLock = async ({ schoolId, student, sessionId }) => {
    const now = new Date();
    const locked = await HomeworkHelpSession.findOneAndUpdate(
        {
            _id: sessionId,
            school: schoolId,
            student: student._id,
            status: 'active',
            $or: [{ turnLockUntil: null }, { turnLockUntil: { $lt: now } }]
        },
        { $set: { turnLockUntil: new Date(now.getTime() + lockMs()) } },
        { new: true }
    ).lean();
    return locked;
};

const releaseTurnLock = async ({ schoolId, student, sessionId }) => {
    await HomeworkHelpSession.updateOne(
        { _id: sessionId, school: schoolId, student: student._id },
        { $set: { turnLockUntil: null } }
    );
};

const readTurnReply = (mode, textValue) => (mode === 'explain' ? readExplainReply(textValue) : readGuideReply(textValue));

const checkTurnOutput = (textValue) => {
    const inspected = inspectGeneratedText(textValue, { allowToken: false });
    if (inspected.ok) return { blocked: false, text: textValue };
    if (inspected.problems.some((problem) => problem.startsWith('inappropriate-language'))) return { blocked: true, text: '' };
    const cleaned = stripFlaggedFormulas(textValue);
    return { blocked: false, text: cleaned };
};

const storeTurn = async ({
    schoolId,
    student,
    session,
    problemIndex,
    mode,
    studentMessage, // null when the first explain turn sends no message
    tutorMessage,
    pushCount,
    safety = false
}) => {
    const now = new Date();
    const problem = session.problems?.[problemIndex] || null;
    const status = tutorMessage ? nextProblemStatus({ current: problem?.status, mode, stage: tutorMessage.stage, verdict: tutorMessage.verdict }) : (problem?.status || 'open');
    const triesBefore = tutorMessage ? countVoiceTries(problemHistory(session, problemIndex)) : 0;
    const maxTriesReached = problem?.maxTriesReached === true
        || (mode === 'guide' && tutorMessage?.stage === 'answer' && triesBefore >= MAX_TRIES_BEFORE_ANSWER);
    const closing = (Number(session.messageCount) || 0) + pushCount >= HOMEWORK_MAX_MESSAGES;
    const messages = [studentMessage, tutorMessage].filter(Boolean);
    const result = await HomeworkHelpSession.updateOne(
        { _id: session._id, school: schoolId, student: student._id, messageCount: { $lt: HOMEWORK_MAX_MESSAGES } },
        {
            $push: { messages: { $each: messages } },
            $inc: {
                messageCount: messages.length,
                creditsSpent: tutorMessage?.credits ? 1 : 0,
                ...(safety ? { safetyFlagCount: 1 } : {})
            },
            $set: {
                [`problems.${problemIndex}.status`]: status,
                [`problems.${problemIndex}.maxTriesReached`]: maxTriesReached,
                lastMessageAt: now,
                turnLockUntil: null,
                ...(closing ? { status: 'closed' } : {})
            }
        }
    );
    return { matched: Number(result?.matchedCount || 0) > 0, status, maxTriesReached, closing };
};

export const homeworkTurn = async ({
    schoolId,
    student,
    sessionId,
    problemIndex,
    mode = 'guide',
    message = '',
    requestId = ''
}) => {
    assertPlatformOn();
    if (!isUuid(requestId)) {
        throw badRequest('This message is missing its request id. Refresh the page and try again.');
    }

    const session = await ownSession({ schoolId, student, sessionId });

    // A lesson review answers from the stored lesson text only; a photo session
    // keeps the lesson-library context it has always used.
    const lessonSource = session.source?.kind === 'lesson'
        ? { kind: 'lesson', text: String(session.source.text || '') }
        : null;
    const modeClass = lessonSource ? session.class : null;
    const promptVersionFor = (turnMode) => {
        if (lessonSource) {
            return turnMode === 'explain' ? HOMEWORK_PROMPT_VERSIONS.explainLesson : HOMEWORK_PROMPT_VERSIONS.guideLesson;
        }
        return turnMode === 'explain' ? HOMEWORK_PROMPT_VERSIONS.explain : HOMEWORK_PROMPT_VERSIONS.guide;
    };
    const fullCopy = lessonSource
        ? 'This lesson\'s chat is full. Open the lesson again to keep going.'
        : 'This photo\'s chat is full. Start a new photo.';

    // A resend of the same turn is free (§13.2).
    const stored = duplicateTurn(session, requestId);
    if (stored) {
        const settings = await getTutorSettings(schoolId);
        const { allowed, explainReason } = await modesFor({ schoolId, student, settings, classId: modeClass });
        const wallet = await ensureWallet({ schoolId, student });
        logger.info('homework_turn_duplicate', { schoolId: String(schoolId), sessionId: String(session._id), mode });
        return { ...stored, allowedModes: allowed, explainReason, balance: walletShape(wallet) };
    }

    if (session.status === 'closed' || Number(session.messageCount) >= HOMEWORK_MAX_MESSAGES) {
        throw fail(409, 'HOMEWORK_SESSION_FULL', fullCopy);
    }
    const index = Number(problemIndex);
    if (!Number.isInteger(index) || index < 0 || index >= (session.problems || []).length) {
        throw badRequest('Pick one of the questions on this page.');
    }
    if (!['guide', 'explain'].includes(mode)) {
        throw badRequest('Pick how you want help.');
    }

    const settings = await getTutorSettings(schoolId);
    if (!settings.homeworkEnabled) {
        throw fail(403, 'HOMEWORK_OFF', 'The homework helper is not turned on for your school.');
    }
    const wallet = await ensureWallet({ schoolId, student });
    await assertStudentCanAsk({ schoolId, student, settings, wallet, homework: true, cost: HOMEWORK_TURN_COST });

    const { allowed, explainBlockedUntil, explainReason } = await modesFor({ schoolId, student, settings, classId: modeClass });
    if (!allowed.includes(mode)) {
        if (mode === 'explain' && explainBlockedUntil) {
            throw fail(
                403,
                'HOMEWORK_EXPLAIN_BLOCKED',
                'Full answers are paused for this class right now.',
                { data: { until: explainBlockedUntil.toISOString() } }
            );
        }
        throw fail(
            403,
            'HOMEWORK_MODE_NOT_ALLOWED',
            mode === 'explain'
                ? 'A parent can turn on "Show me how".'
                : 'That help mode is not available right now.'
        );
    }

    const raw = String(message || '').trim();
    const history = problemHistory(session, index);
    const explainFirstTurn = mode === 'explain' && !history.some((row) => row.role === 'tutor');
    if (!raw && !explainFirstTurn) {
        throw badRequest('Write your answer or question first.');
    }
    if (raw.length > HOMEWORK_MESSAGE_CHARS) {
        throw badRequest(`Keep your message under ${HOMEWORK_MESSAGE_CHARS} characters.`);
    }

    const roster = await classRoster({ schoolId, classId: session.class });
    const name = displayNameOf(student);
    const scrubbed = raw ? scrubForPrompt(raw, { name, roster }) : '';

    const locked = await takeTurnLock({ schoolId, student, sessionId: session._id });
    if (!locked) {
        const fresh = await HomeworkHelpSession.findOne({ _id: session._id, school: schoolId, student: student._id }).select('status messageCount turnLockUntil').lean();
        logger.info('homework_turn_locked', { schoolId: String(schoolId), sessionId: String(session._id), mode });
        if (!fresh) throw fail(404, 'HOMEWORK_NOT_FOUND', 'This homework session was not found.');
        if (fresh.status === 'closed' || Number(fresh.messageCount) >= HOMEWORK_MAX_MESSAGES) {
            throw fail(409, 'HOMEWORK_SESSION_FULL', fullCopy);
        }
        throw fail(409, 'HOMEWORK_TURN_IN_PROGRESS', 'Wait for the answer to your last message.');
    }

    const now = new Date();

    // §13.4: a child in distress gets the fixed reply before any AI call, and is not charged.
    if (raw && matchesSafeguarding(raw)) {
        const stored = await storeTurn({
            schoolId,
            student,
            session: locked,
            problemIndex: index,
            mode,
            studentMessage: {
                role: 'student',
                problemIndex: index,
                mode,
                text: scrubbed,
                stage: null,
                verdict: null,
                credits: 0,
                tokens: 0,
                model: '',
                promptVersion: promptVersionFor(mode),
                requestId,
                safetyFlag: 'safeguarding',
                at: now
            },
            tutorMessage: {
                role: 'tutor',
                problemIndex: index,
                mode,
                text: SAFETY_REPLY,
                stage: null,
                verdict: null,
                credits: 0,
                tokens: 0,
                model: '',
                promptVersion: promptVersionFor(mode),
                requestId,
                safetyFlag: null,
                at: now
            },
            pushCount: 2,
            safety: true
        });
        if (!stored.matched) {
            await releaseTurnLock({ schoolId, student, sessionId: session._id });
            throw fail(409, 'HOMEWORK_SESSION_FULL', fullCopy);
        }
        logger.warn('homework_safety_flag', { schoolId: String(schoolId), sessionId: String(session._id), kind: 'safeguarding' });
        await notifyStaff({
            schoolId,
            classId: session.class,
            subject: 'A homework helper message needs a check',
            message: 'Open the homework helper in the app to review a flagged message.',
            metadata: { kind: 'homework_safety_flag', sessionId: String(session._id) }
        });
        const after = await ensureWallet({ schoolId, student });
        return {
            reply: SAFETY_REPLY,
            stage: null,
            verdict: null,
            problemIndex: index,
            safety: true,
            allowedModes: allowed,
            explainBlockedUntil,
            explainReason,
            balance: walletShape(after)
        };
    }

    const charged = await claimCredit({ schoolId, student, homeworkId: session._id, amount: HOMEWORK_TURN_COST, note: 'Homework turn' });
    if (!charged) {
        await releaseTurnLock({ schoolId, student, sessionId: session._id });
        throw fail(402, 'TUTOR_NO_CREDIT', 'You are out of questions. Ask your parent or the centre for more.');
    }

    const refundTurn = async (reason) => {
        await refundCredit({ schoolId, student, homeworkId: session._id, amount: HOMEWORK_TURN_COST, note: `Homework turn failed (${reason})` });
        logger.warn('homework_refund', { schoolId: String(schoolId), sessionId: String(session._id), amount: HOMEWORK_TURN_COST, reason });
    };

    let subjectName = lessonSource ? String(session.source.subjectName || '') : '';
    let lessons = [];
    let standards = [];
    if (session.subject && !lessonSource) {
        try {
            const subjectDoc = await Subject.findOne({ _id: session.subject, school: schoolId }).select('name').lean();
            subjectName = subjectDoc?.name || '';
            const found = await pickLessons({
                schoolId,
                subjectId: session.subject,
                grade: session.grade,
                question: `${session.problems?.[index]?.text || ''} ${scrubbed}`.trim()
            });
            lessons = Array.isArray(found) ? found : [];
            const foundStandards = await standardsForGrade({ schoolId, subjectId: session.subject, grade: session.grade, limit: 15 });
            standards = Array.isArray(foundStandards) ? foundStandards : [];
        } catch (error) {
            logger.warn('homework_context_failed', { schoolId: String(schoolId), sessionId: String(session._id), error: error?.message });
            lessons = [];
            standards = [];
        }
    }

    const tries = countVoiceTries(history);
    const lastTutorStage = [...history].reverse().find((row) => row.role === 'tutor')?.stage || null;
    const prompt = buildHomeworkTurnPrompt({
        mode,
        problem: session.problems?.[index] || {},
        source: lessonSource,
        studentMessage: scrubbed,
        history,
        tries,
        lastTutorStage,
        subjectName,
        grade: session.grade,
        language: session.language,
        languageLevel: session.languageLevel,
        lessons,
        standards
    });

    const started = Date.now();
    let reply;
    try {
        reply = await connectAi(prompt, { ...TUTOR_AI, maxTokens: TURN_MAX_TOKENS });
    } catch (error) {
        await refundTurn('ai_failed');
        await releaseTurnLock({ schoolId, student, sessionId: session._id });
        logger.warn('homework_turn_failed', { schoolId: String(schoolId), sessionId: String(session._id), mode, ms: Date.now() - started, error: error?.message });
        throw fail(502, 'HOMEWORK_AI_FAILED', 'The helper could not answer just now. Your question was returned.');
    }

    const parsed = readTurnReply(mode, reply?.text);
    if (!parsed.text) {
        await refundTurn('ai_empty');
        await releaseTurnLock({ schoolId, student, sessionId: session._id });
        throw fail(502, 'HOMEWORK_AI_EMPTY', 'The helper could not answer just now. Your question was returned.');
    }

    // §13.4 output rules: scrub echoed names, then inspect; profanity is never shown.
    const scrubbedReply = scrubForPrompt(parsed.text, { name, roster });
    const checked = checkTurnOutput(scrubbedReply);
    if (!checked.blocked && !String(checked.text || '').trim()) {
        await refundTurn('ai_empty');
        await releaseTurnLock({ schoolId, student, sessionId: session._id });
        throw fail(502, 'HOMEWORK_AI_EMPTY', 'The helper could not answer just now. Your question was returned.');
    }
    const promptVersion = promptVersionFor(mode);
    const tutorBase = {
        role: 'tutor',
        problemIndex: index,
        mode,
        stage: parsed.stage,
        verdict: parsed.verdict,
        credits: HOMEWORK_TURN_COST,
        tokens: Number(reply?.totalTokenCount) || 0,
        model: String(reply?.modelName || ''),
        promptVersion,
        requestId,
        ms: Date.now() - started,
        at: now
    };

    if (checked.blocked) {
        await refundTurn('output_blocked');
        const stored = await storeTurn({
            schoolId,
            student,
            session: locked,
            problemIndex: index,
            mode,
            studentMessage: raw
                ? {
                    role: 'student',
                    problemIndex: index,
                    mode,
                    text: scrubbed,
                    stage: null,
                    verdict: null,
                    credits: 0,
                    tokens: 0,
                    model: '',
                    promptVersion,
                    requestId,
                    at: now
                }
                : null,
            tutorMessage: { ...tutorBase, text: '(reply withheld)', credits: 0, safetyFlag: 'output_blocked' },
            pushCount: raw ? 2 : 1
        });
        if (!stored.matched) await releaseTurnLock({ schoolId, student, sessionId: session._id });
        logger.warn('homework_safety_flag', { schoolId: String(schoolId), sessionId: String(session._id), kind: 'output_blocked' });
        throw fail(502, 'HOMEWORK_AI_FAILED', 'The helper could not answer just now. Your question was returned.');
    }

    const written = await storeTurn({
        schoolId,
        student,
        session: locked,
        problemIndex: index,
        mode,
        studentMessage: raw
            ? {
                role: 'student',
                problemIndex: index,
                mode,
                text: scrubbed,
                stage: null,
                verdict: null,
                credits: 0,
                tokens: 0,
                model: '',
                promptVersion,
                requestId,
                at: now
            }
            : null,
        tutorMessage: { ...tutorBase, text: checked.text },
        pushCount: raw ? 2 : 1
    });
    if (!written.matched) {
        await refundTurn('session_full');
        await releaseTurnLock({ schoolId, student, sessionId: session._id });
        throw fail(409, 'HOMEWORK_SESSION_FULL', fullCopy);
    }

    await recordUsage({
        schoolId,
        userId: student.user,
        reply,
        feature: 'tutor-homework-turn',
        refs: { student: student._id, homework: session._id },
        billable: false
    });

    logger.info('homework_turn_ok', {
        schoolId: String(schoolId),
        sessionId: String(session._id),
        mode,
        stage: parsed.stage,
        verdict: parsed.verdict,
        ms: Date.now() - started,
        tokens: Number(reply?.totalTokenCount) || 0,
        promptVersion
    });

    const after = await ensureWallet({ schoolId, student });
    return {
        reply: displayText(checked.text),
        stage: parsed.stage,
        verdict: parsed.verdict,
        problemIndex: index,
        problem: {
            index,
            status: written.status,
            maxTriesReached: written.maxTriesReached
        },
        sessionClosed: written.closing,
        allowedModes: allowed,
        explainBlockedUntil,
        explainReason,
        balance: walletShape(after)
    };
};