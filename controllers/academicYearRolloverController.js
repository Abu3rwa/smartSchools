import Class from '../models/Class.js';
import LiveLesson from '../models/LiveLesson.js';
import Student from '../models/Student.js';
import School from '../models/School.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { resolveSchoolAcademicYear } from '../utils/academicYear.js';
import { moveLiveLessonToClass } from '../helpers/liveLessonYearMove.js';
import { buildPromotionPlan, describePlan } from '../services/yearChange/promotionPlan.js';
import { clearYearDetails, closeYear, listYears, reopenYear } from '../services/yearChange/yearClose.js';
import { describeLatestRun, runPromotionPlan, undoPromotionRun } from '../services/yearChange/promotionRun.js';

/**
 * @desc    List academic years that have at least one class or student
 * @route   GET /api/schools/me/academic-years
 * @access  Private (all authenticated users — filtered by school policy)
 */
export const getAcademicYears = asyncHandler(async (req, res) => {
    const school = await School.findById(req.schoolId)
        .select('settings.currentAcademicYear settings.academicYearStartMonth settings.academicYearAccess');
    const currentAcademicYear = resolveSchoolAcademicYear(school);
    const isAdmin = ['admin', 'super_admin'].includes(req.user.role);
    const allowHistorical = school?.settings?.academicYearAccess?.allowHistoricalAccess === true;

    // Non-admins only see the current year when historical access is off
    if (!isAdmin && !allowHistorical) {
        return res.json({
            success: true,
            data: { academicYears: [currentAcademicYear], currentAcademicYear }
        });
    }

    const [classYears, studentYears] = await Promise.all([
        Class.distinct('academicYear', { school: req.schoolId }),
        Student.distinct('academicYear', { school: req.schoolId }),
    ]);
    const combined = [...new Set([...classYears, ...studentYears, currentAcademicYear])].filter(Boolean).sort();
    res.json({ success: true, data: { academicYears: combined, currentAcademicYear } });
});

/**
 * Rollover copies classes, not the lessons anchored to them, so a teacher's
 * library stays filed under last year's class until this runs. It re-points
 * classId and academicYear together through the same helper the per-lesson
 * "move to year" action uses. Only called when the admin asks for it, because it
 * moves every teacher's lessons across the school in one pass.
 */
const carryLiveLessonsToYear = async (schoolId, classPairs) => {
    const summary = { scanned: 0, moved: 0, subjectCleared: 0, skippedOpenSession: 0 };
    for (const { fromClassId, toClass } of classPairs) {
        const lessons = await LiveLesson.find({ school: schoolId, classId: fromClassId })
            .select('_id classId subjectId')
            .lean();
        for (const lesson of lessons) {
            summary.scanned++;
            const result = await moveLiveLessonToClass({
                lesson,
                targetClass: toClass,
                save: (patch) => LiveLesson.updateOne({ _id: lesson._id, school: schoolId }, { $set: patch }),
            });
            if (!result.ok) {
                summary.skippedOpenSession++;
                continue;
            }
            summary.moved++;
            if (result.subjectCleared) summary.subjectCleared++;
        }
    }
    return summary;
};

/**
 * @desc    Create the new year's missing classes from the previous year, optionally with teachers and subjects
 * @route   POST /api/schools/me/rollover/classes
 * @access  Private (Admin)
 */
export const copyClassesFromYear = asyncHandler(async (req, res) => {
    const { fromAcademicYear, toAcademicYear } = req.body;
    const { includeLiveLessons, includeTeachers } = req.body;
    for (const [name, value] of Object.entries({ includeLiveLessons, includeTeachers })) {
        if (value !== undefined && typeof value !== 'boolean') {
            return res.status(400).json({ success: false, message: `${name} must be true or false` });
        }
    }
    if (!fromAcademicYear || !toAcademicYear) {
        return res.status(400).json({
            success: false,
            message: 'fromAcademicYear and toAcademicYear are required'
        });
    }
    if (fromAcademicYear === toAcademicYear) {
        return res.status(400).json({
            success: false,
            message: 'From and to academic years must be different'
        });
    }

    const sourceClasses = await Class.find({ school: req.schoolId, academicYear: fromAcademicYear });
    const existing = sourceClasses.filter((cls) => cls.isActive !== false);
    if (existing.length === 0) {
        return res.status(400).json({
            success: false,
            message: `No active classes found for ${fromAcademicYear}`
        });
    }

    // Only what is missing is created, so a copy that stopped halfway can be run again.
    const created = [];
    const classPairs = [];
    let alreadyThere = 0;
    for (const cls of existing) {
        const match = await Class.findOne({
            school: req.schoolId,
            academicYear: toAcademicYear,
            grade: cls.grade,
            section: cls.section
        });
        if (match) {
            alreadyThere++;
            classPairs.push({ fromClassId: cls._id, toClass: match });
            continue;
        }
        const newClass = await Class.create({
            school: req.schoolId,
            name: cls.name,
            grade: cls.grade,
            section: cls.section,
            academicYear: toAcademicYear,
            department: cls.department || undefined,
            room: cls.room,
            capacity: cls.capacity ?? 40,
            isActive: true,
            ...(includeTeachers === true
                ? {
                    classTeacher: cls.classTeacher || undefined,
                    subjects: (cls.subjects || []).map((entry) => ({ subject: entry.subject, teacher: entry.teacher }))
                }
                : {})
        });
        created.push(newClass);
        classPairs.push({ fromClassId: cls._id, toClass: newClass });
    }

    const liveLessons = includeLiveLessons === true
        ? await carryLiveLessonsToYear(req.schoolId, classPairs)
        : null;

    res.status(201).json({
        success: true,
        message: `Created ${created.length} classes for ${toAcademicYear}`,
        data: { classes: created, count: created.length, alreadyThere, liveLessons }
    });
});

/**
 * @desc    Deactivate all classes for an academic year
 * @route   POST /api/schools/me/rollover/deactivate-year
 * @access  Private (Admin)
 */
export const deactivateYear = asyncHandler(async (req, res) => {
    const { academicYear } = req.body;
    const dryRun = req.query.dryRun === 'true';
    if (!academicYear) {
        return res.status(400).json({ success: false, message: 'academicYear is required' });
    }
    if (academicYear === req.schoolAcademicYear) {
        return res.status(409).json({
            success: false,
            message: `${academicYear} is the current school year. Switch to the new year first.`
        });
    }

    if (dryRun) {
        const count = await Class.countDocuments({ school: req.schoolId, academicYear, isActive: true });
        return res.json({
            success: true,
            dryRun: true,
            message: `Would deactivate ${count} active classes for ${academicYear}`,
            data: { wouldDeactivate: count }
        });
    }

    const result = await Class.updateMany(
        { school: req.schoolId, academicYear },
        { isActive: false }
    );

    res.json({
        success: true,
        message: `Deactivated ${result.modifiedCount} classes for ${academicYear}`,
        data: { modifiedCount: result.modifiedCount }
    });
});

/**
 * @desc    Preview (dryRun=true) or run the move of students into the new year
 * @route   POST /api/schools/me/rollover/promote-students
 * @access  Private (Admin)
 */
export const promoteStudents = asyncHandler(async (req, res) => {
    const plan = await buildPromotionPlan({
        schoolId: req.schoolId,
        fromAcademicYear: req.body?.fromAcademicYear,
        toAcademicYear: req.body?.toAcademicYear,
        options: req.body?.options
    });
    const { counts } = plan;

    if (req.query.dryRun === 'true') {
        return res.json({
            success: true,
            dryRun: true,
            message: `Preview: ${counts.promote} promote, ${counts.retain} repeat, ${counts.graduate} graduate, ${counts.stay} stay`,
            data: describePlan(plan)
        });
    }

    const result = await runPromotionPlan({ schoolId: req.schoolId, userId: req.user._id, plan });
    res.json({
        success: true,
        message: `Promotion complete. Promoted: ${result.promoted}, Repeating: ${result.retained}, Graduated: ${result.graduated}, Skipped: ${result.skipped}`,
        data: result
    });
});

/**
 * @desc    The latest bulk promotion, for the undo button
 * @route   GET /api/schools/me/rollover/latest-run
 * @access  Private (Admin)
 */
export const getLatestPromotionRun = asyncHandler(async (req, res) => {
    res.json({ success: true, data: await describeLatestRun({ schoolId: req.schoolId }) });
});

/**
 * @desc    Put the students of a bulk promotion back where they were
 * @route   POST /api/schools/me/rollover/runs/:runId/undo
 * @access  Private (Admin)
 */
export const undoPromotion = asyncHandler(async (req, res) => {
    const data = await undoPromotionRun({ schoolId: req.schoolId, runId: req.params.runId, userId: req.user._id });
    res.json({
        success: true,
        message: `Put back ${data.restored} students. ${data.kept.length} were left as they are.`,
        data
    });
});

/**
 * @desc    Every school year so far, whether it is closed and what it still holds
 * @route   GET /api/schools/me/academic-years/overview
 * @access  Private (Admin)
 */
export const getYearsOverview = asyncHandler(async (req, res) => {
    res.json({ success: true, data: { years: await listYears({ schoolId: req.schoolId }) } });
});

/**
 * @desc    Lock a past year and save its student summaries (again to refresh them)
 * @route   POST /api/schools/me/academic-years/:academicYear/close
 * @access  Private (Admin)
 */
export const closeAcademicYear = asyncHandler(async (req, res) => {
    const { academicYear } = req.params;
    const year = await closeYear({ schoolId: req.schoolId, academicYear, userId: req.user._id });
    res.json({ success: true, message: `${academicYear} is closed`, data: { year } });
});

/**
 * @desc    Unlock a closed year whose details have not been cleared
 * @route   POST /api/schools/me/academic-years/:academicYear/reopen
 * @access  Private (Admin)
 */
export const reopenAcademicYear = asyncHandler(async (req, res) => {
    const { academicYear } = req.params;
    const year = await reopenYear({
        schoolId: req.schoolId,
        academicYear,
        userId: req.user._id,
        reason: req.body?.reason
    });
    res.json({ success: true, message: `${academicYear} is open again`, data: { year } });
});

/**
 * @desc    Permanently delete a closed year's individual marks, keeping the summaries
 * @route   POST /api/schools/me/academic-years/:academicYear/clear-details
 * @access  Private (Admin)
 */
export const clearAcademicYearDetails = asyncHandler(async (req, res) => {
    const { academicYear } = req.params;
    const year = await clearYearDetails({
        schoolId: req.schoolId,
        academicYear,
        confirmYear: req.body?.confirmYear
    });
    res.json({ success: true, message: `The detailed marks of ${academicYear} were cleared`, data: { year } });
});
