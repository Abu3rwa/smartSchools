import GradebookConfig, { DEFAULT_CATEGORIES } from '../models/GradebookConfig.js';
import { findExamPeriodForDate, findSemesterForDate, semesterByMonth } from '../utils/schoolPeriods.js';
import { resolveSchoolActiveSemester } from '../utils/academicPeriod.js';

/**
 * Get the gradebook config for a school + academic year.
 * Returns null if none exists (callers should fall back to defaults).
 *
 * There is only ever one config per school and year, so isActive is ignored:
 * a failed save used to switch the only config off and leave it hidden.
 */
export const getGradebookConfig = async (schoolId, academicYear) => {
    if (!schoolId || !academicYear) return null;

    return GradebookConfig.findOne({ school: schoolId, academicYear }).lean();
};

/**
 * Get config for current school, any active year — convenience for when caller
 * does not know the year yet.
 */
export const getActiveGradebookConfig = async (schoolId) => {
    if (!schoolId) return null;

    return GradebookConfig.findOne({ school: schoolId, isActive: true })
        .sort({ createdAt: -1 })
        .lean();
};

/**
 * The school's per-category maximum marks, keyed by normalised category.
 * Categories the school never set are left out, so callers fall through to the
 * app-wide defaults instead of inheriting a stored null.
 */
export const getCategoryMaxMarks = async (schoolId, academicYear = null) => {
    const config = (await getGradebookConfig(schoolId, academicYear))
        || (await getActiveGradebookConfig(schoolId));

    const map = {};
    for (const category of config?.categories || []) {
        const value = Number(category?.defaultMaxMarks);
        if (!category?.key || !Number.isFinite(value) || value <= 0) continue;
        map[String(category.key).trim().toLowerCase().replace(/[\s-]+/g, '_')] = value;
    }
    return map;
};

/**
 * Save the gradebook config for a school + academic year. The year's existing
 * config is updated in place, so nothing is switched off before the save works.
 */
export const createGradebookConfig = async ({ school, academicYear, semesters, categories, gradingPolicy, createdBy }) => {
    const existing = await GradebookConfig.findOne({ school, academicYear }).select('_id').lean();
    if (existing) {
        return updateGradebookConfig(existing._id, {
            semesters,
            categories: Array.isArray(categories) && categories.length > 0 ? categories : undefined,
            gradingPolicy,
            isActive: true
        });
    }

    const config = new GradebookConfig({
        school,
        academicYear,
        semesters: semesters || [],
        categories: Array.isArray(categories) && categories.length > 0 ? categories : DEFAULT_CATEGORIES,
        gradingPolicy: gradingPolicy || {},
        isActive: true,
        createdBy
    });

    return config.save();
};

/**
 * Update an existing gradebook config.
 */
export const updateGradebookConfig = async (configId, updates) => {
    const allowed = {};

    if (updates.semesters !== undefined) allowed.semesters = updates.semesters;
    if (updates.categories !== undefined) allowed.categories = updates.categories;
    if (updates.gradingPolicy !== undefined) allowed.gradingPolicy = updates.gradingPolicy;
    if (updates.isActive !== undefined) allowed.isActive = updates.isActive;

    return GradebookConfig.findByIdAndUpdate(configId, { $set: allowed }, { new: true, runValidators: true });
};

/**
 * Clone a config for a new academic year.
 * Copies categories and gradingPolicy; resets semesters to empty (dates need updating).
 */
export const cloneGradebookConfig = async (configId, newAcademicYear, createdBy) => {
    const source = await GradebookConfig.findById(configId).lean();
    if (!source) return null;

    const existing = await GradebookConfig.findOne({ school: source.school, academicYear: newAcademicYear })
        .select('_id')
        .lean();
    if (existing) {
        const error = new Error(`${newAcademicYear} already has a gradebook setup. Open that year to change it.`);
        error.statusCode = 409;
        throw error;
    }

    const clone = new GradebookConfig({
        school: source.school,
        academicYear: newAcademicYear,
        semesters: [], // dates must be set for the new year
        categories: source.categories,
        gradingPolicy: source.gradingPolicy,
        isActive: true,
        createdBy
    });

    return clone.save();
};

/**
 * Get active categories for a school. Returns defaults if no config exists.
 */
export const getCategories = async (schoolId, academicYear) => {
    const config = await getGradebookConfig(schoolId, academicYear);
    if (config?.categories?.length > 0) {
        return config.categories.filter((c) => c.isActive);
    }
    return DEFAULT_CATEGORIES.filter((c) => c.isActive);
};

// A semester's last day is stored as midnight, so compare from the start of the
// date's own day to keep that whole day inside the semester.
const coversDate = (date) => {
    const dayStart = new Date(date);
    dayStart.setUTCHours(0, 0, 0, 0);
    return { startDate: { $lte: date }, endDate: { $gte: dayStart } };
};

/**
 * Resolve semester number for a date from whichever school year covers it, with
 * the month rule (Aug-Dec = 1, Jan-Jul = 2) when no semester does.
 */
export const resolveSemesterForDate = async (schoolId, date) => {
    if (!schoolId || !date) return null;

    const d = new Date(date);
    const config = await GradebookConfig.findOne({
        school: schoolId,
        semesters: { $elemMatch: coversDate(d) }
    })
        .sort({ academicYear: -1 })
        .lean();

    return findSemesterForDate(config?.semesters, d)?.number ?? semesterByMonth(d);
};

/**
 * The semester "now" for screens that open on the current period: today's
 * configured semester, then the school's active semester, then the month rule.
 */
export const resolveCurrentSemester = async (schoolId, school, now = new Date()) => {
    if (schoolId) {
        const config = await GradebookConfig.findOne({
            school: schoolId,
            semesters: { $elemMatch: coversDate(now) }
        })
            .sort({ academicYear: -1 })
            .lean();
        const semester = findSemesterForDate(config?.semesters, now);
        if (semester) return semester.number;
    }
    return resolveSchoolActiveSemester(school, now);
};

/**
 * Resolve exam period type for a date using gradebook config.
 * Returns 'midterm', 'final', or null.
 */
export const resolveExamPeriodForDate = async (schoolId, date) => {
    if (!schoolId || !date) return null;

    const d = new Date(date);
    const config = await GradebookConfig.findOne({
        school: schoolId,
        'semesters.examPeriods': { $elemMatch: coversDate(d) }
    })
        .sort({ academicYear: -1 })
        .lean();

    return findExamPeriodForDate(config?.semesters, d)?.type ?? null;
};
