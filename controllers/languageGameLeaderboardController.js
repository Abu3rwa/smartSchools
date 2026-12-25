import mongoose from 'mongoose';
import { asyncHandler } from '../middleware/errorHandler.js';
import { resolveSchoolFeatureContext } from '../middleware/featureGate.js';
import Student from '../models/Student.js';
import Subject from '../models/Subject.js';
import Class from '../models/Class.js';
import GameProfile from '../models/GameProfile.js';
import GameRewardEvent from '../models/GameRewardEvent.js';
import GameClassSetting from '../models/GameClassSetting.js';
import SchoolCalendarConfig from '../models/SchoolCalendarConfig.js';
import { DEFAULT_SCHOOL_TIMEZONE, resolveTimeZone } from '../utils/schoolTimezone.js';
import { leaderboardIsOn, loadSchoolRules } from '../services/skillpath/schoolRules.js';
import { studentRace } from '../services/skillpath/raceService.js';
import { getTeacherClassIds, resolveTeacherProfile } from '../helpers/teacherScoping.js';
import {
    accuracyFor,
    compareLeaderboardRows,
    displayNameFor,
    leaderboardMatch,
    leaderboardPipeline,
    rankRows,
    rowsForStudent,
    settlePreviousPodium,
    windowBoundsFor
} from '../services/languageGameLeaderboard.js';

const roleSet = (req) => new Set([req.user?.role, ...(req.user?.roles || [])].filter(Boolean));
const isAdmin = (req) => ['admin', 'super_admin'].some((role) => roleSet(req).has(role));
const isStaff = (req) => ['teacher', 'admin', 'super_admin'].some((role) => roleSet(req).has(role));

const schoolTimeZone = async () => {
    const config = await SchoolCalendarConfig.findOne().select('timezone').lean();
    return resolveTimeZone(config?.timezone) || DEFAULT_SCHOOL_TIMEZONE;
};

const studentClasses = (student) => [...new Set(
    [student.currentClass, ...(student.enrolledClasses || [])].filter(Boolean).map(String)
)];

const unavailable = (res, reason, extra = {}) => res.json({
    success: true,
    data: { available: false, reason, rows: [], myRow: null, ...extra }
});

export const getLeaderboard = asyncHandler(async (req, res) => {
    const scope = req.query.scope === 'school' ? 'school' : 'class';
    const window = ['week', 'month', 'all'].includes(req.query.window) ? req.query.window : 'week';
    const limit = Math.min(100, Math.max(1, Math.round(Number(req.query.limit) || 50)));

    const featureContext = await resolveSchoolFeatureContext(req.schoolId);
    if (featureContext?.features?.skillpathLeaderboard !== true) {
        return unavailable(res, 'feature_locked');
    }

    const rawSubject = String(req.query.subjectId || '').trim();
    let subjectId; // undefined = combined, null = General
    let subjectCode = 'all';
    if (rawSubject.toLowerCase() === 'general') {
        subjectId = null;
        subjectCode = 'general';
    } else if (rawSubject) {
        if (!mongoose.isValidObjectId(rawSubject)) {
            return res.status(400).json({ success: false, message: 'Choose a subject from the list.' });
        }
        const subject = await Subject.findOne({ _id: rawSubject, school: req.schoolId }).select('code').lean();
        if (!subject) return res.status(400).json({ success: false, message: 'The selected subject was not found.' });
        subjectId = rawSubject;
        subjectCode = String(subject.code || rawSubject).toLowerCase();
    }

    let classId = null;
    let classDoc = null;
    if (scope === 'class') {
        classId = String(req.query.classId || '').trim();
        if (!mongoose.isValidObjectId(classId)) {
            return res.status(400).json({ success: false, message: 'Choose a class.' });
        }
        classDoc = await Class.findOne({ _id: classId, school: req.schoolId }).select('_id createdAt').lean();
        if (!classDoc) return res.status(404).json({ success: false, message: 'Class not found.' });
    }

    const staff = isStaff(req);
    let viewerStudent = null;
    if (!staff) {
        viewerStudent = await Student.findOne({ user: req.user._id, school: req.schoolId })
            .select('_id firstName lastName currentClass enrolledClasses')
            .sort({ createdAt: -1 })
            .lean();
        if (!viewerStudent) return res.status(404).json({ success: false, message: 'Student profile not found.' });
        if (scope === 'class' && !studentClasses(viewerStudent).includes(classId)) {
            return res.status(403).json({ success: false, message: 'You are not in this class.' });
        }
    } else if (!isAdmin(req)) {
        const teacher = await resolveTeacherProfile(req);
        if (!teacher) return res.status(403).json({ success: false, message: 'Only a teacher profile can see class boards.' });
        if (scope === 'class') {
            const teacherClassIds = (await getTeacherClassIds(teacher._id)).map(String);
            if (!teacherClassIds.includes(classId)) {
                return res.status(403).json({ success: false, message: 'You are not assigned to this class.' });
            }
        }
    }

    const rules = await loadSchoolRules(req.schoolId);
    const classSetting = scope === 'class'
        ? await GameClassSetting.findOne({ school: req.schoolId, class: classId }).lean()
        : null;
    const isOn = scope === 'class' ? leaderboardIsOn({ rules, classSetting, classDoc }) : rules.leaderboard !== false;
    if (!isOn) return unavailable(res, 'class_disabled', { scope, window });

    const now = new Date();
    const timeZone = await schoolTimeZone();
    const bounds = windowBoundsFor(window, now, timeZone);
    const match = leaderboardMatch({ schoolId: req.schoolId, classId, subjectId, bounds });
    const grouped = await GameRewardEvent.aggregate(leaderboardPipeline(match));

    const studentIds = grouped.map((row) => row._id);
    const students = await Student.find({ _id: { $in: studentIds } }).select('firstName lastName').lean();
    const studentMap = new Map(students.map((student) => [String(student._id), student]));
    const profiles = await GameProfile.find({ student: { $in: studentIds } }).select('student streakWeeks').lean();
    const streakMap = new Map(profiles.map((profile) => [String(profile.student), profile.streakWeeks || 0]));

    const masked = !staff;
    let ranked = grouped
        .filter((row) => studentMap.has(String(row._id)))
        .map((row) => ({
            studentId: String(row._id),
            displayName: displayNameFor(studentMap.get(String(row._id)), masked),
            xp: row.xp,
            attempts: row.attempts,
            correct: row.correct,
            accuracy: accuracyFor(row.correct, row.attempts),
            streakWeeks: streakMap.get(String(row._id)) || 0
        }));
    let totalRanked = ranked.length;

    // Every board counts the active students who have not practiced yet, so
    // "All classes" can never hold fewer students than one of its classes.
    const notYet = {
        school: req.schoolId,
        status: 'active',
        _id: { $nin: ranked.map((row) => row.studentId) },
        ...(scope === 'class' ? { $or: [{ currentClass: classId }, { enrolledClasses: classId }] } : {})
    };
    if (scope === 'school' && !staff) {
        // A student is told how many, and never who.
        totalRanked += await Student.countDocuments(notYet);
    } else {
        const roster = await Student.find(notYet).select('_id firstName lastName').lean();
        const rosterProfiles = await GameProfile.find({
            student: { $in: roster.map((student) => student._id) }
        }).select('student streakWeeks').lean();
        const rosterStreak = new Map(rosterProfiles.map((profile) => [String(profile.student), profile.streakWeeks || 0]));
        ranked.push(...roster.map((student) => ({
            studentId: String(student._id),
            displayName: displayNameFor(student, masked),
            xp: 0,
            attempts: 0,
            correct: 0,
            accuracy: null,
            streakWeeks: rosterStreak.get(String(student._id)) || 0
        })));
        totalRanked = ranked.length;
    }
    ranked = rankRows(ranked);

    const viewerId = viewerStudent ? String(viewerStudent._id) : null;
    const myRow = ranked.find((row) => row.studentId === viewerId) || null;

    await settlePreviousPodium({
        schoolId: req.schoolId,
        scope,
        classId,
        subjectId,
        subjectCode,
        window,
        now,
        timeZone
    });

    // Browsers that still hold the old student page read this route. They get
    // the same few rows as the new page, and no classmate's id.
    const rows = staff ? ranked.slice(0, limit) : rowsForStudent(ranked, viewerId).map((row) => ({
        rank: row.rank,
        studentId: row.studentId === viewerId ? viewerId : `place-${row.rank}`,
        displayName: row.displayName,
        xp: row.xp,
        attempts: row.attempts,
        accuracy: row.accuracy,
        streakWeeks: row.streakWeeks
    }));

    res.json({
        success: true,
        data: {
            available: true,
            scope,
            window,
            periodKey: bounds.periodKey,
            classId,
            subjectId: subjectId === undefined ? null : subjectId,
            rows,
            myRow: myRow ? { ...myRow, inTop: myRow.rank <= limit } : null,
            totalRanked
        }
    });
});

/** The student's own page: their class, this week, and only the rows it shows. */
export const getMyRace = asyncHandler(async (req, res) => {
    const student = await Student.findOne({ user: req.user._id, school: req.schoolId })
        .select('_id firstName lastName currentClass enrolledClasses')
        .sort({ createdAt: -1 })
        .lean();
    if (!student) return res.status(404).json({ success: false, message: 'Student profile not found.' });
    const featureContext = await resolveSchoolFeatureContext(req.schoolId);
    if (featureContext?.features?.skillpathLeaderboard !== true) {
        return res.json({ success: true, data: { available: false, reason: 'feature_locked' } });
    }
    res.json({ success: true, data: await studentRace(req, student) });
});

export const setClassLeaderboard = asyncHandler(async (req, res) => {
    const classId = String(req.params.classId || '');
    if (!mongoose.isValidObjectId(classId)) {
        return res.status(400).json({ success: false, message: 'Choose a class.' });
    }
    const classDoc = await Class.findOne({ _id: classId, school: req.schoolId }).select('classTeacher').lean();
    if (!classDoc) return res.status(404).json({ success: false, message: 'Class not found.' });
    if (!isAdmin(req)) {
        const teacher = await resolveTeacherProfile(req);
        if (!teacher || String(classDoc.classTeacher || '') !== String(teacher._id)) {
            return res.status(403).json({ success: false, message: 'Only the class teacher can change this setting.' });
        }
    }
    const enabled = req.body?.enabled === true || req.body?.enabled === 'true';
    const setting = await GameClassSetting.findOneAndUpdate(
        { school: req.schoolId, class: classId },
        {
            $set: { leaderboardEnabled: enabled, updatedBy: req.user._id },
            $setOnInsert: { school: req.schoolId, class: classId }
        },
        { upsert: true, new: true, setDefaultsOnInsert: true }
    ).lean();
    res.json({
        success: true,
        data: { setting: { classId, leaderboardEnabled: setting.leaderboardEnabled } }
    });
});
