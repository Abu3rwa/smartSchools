import { getCategories } from '../services/gradebookConfigService.js';

// A General test must land in a real gradebook category, so it starts in the
// school's most common one unless the teacher picks another.
export const DEFAULT_GENERAL_TEST_CATEGORY = 'classwork';

// Gradebook categories are free labels; Grade.gradeType keeps its own enum.
// Unknown custom categories record as "other" while keeping their label.
const CATEGORY_GRADE_TYPES = {
    classwork: 'classwork',
    homework: 'homework',
    quiz: 'quiz',
    test: 'monthly_test',
    project: 'project',
    participation: 'participation',
    oral: 'oral',
    practical: 'practical',
    midterm_exam: 'midterm_exam',
    final_exam: 'final_exam',
    exam: 'semester_exam'
};

export const normalizeGradebookCategoryKey = (value) =>
    String(value || '')
        .trim()
        .toLowerCase()
        .replace(/[\s-]+/g, '_');

export const gradeTypeFromGradebookCategory = (category) =>
    CATEGORY_GRADE_TYPES[normalizeGradebookCategoryKey(category)] || 'other';

const activeCategoryKeys = async (schoolId, academicYear) => {
    const categories = await getCategories(schoolId, academicYear);
    return (categories || [])
        .map((row) => normalizeGradebookCategoryKey(row?.key))
        .filter(Boolean);
};

/**
 * Resolve the category a General test is recorded under.
 * A requested key must be one of the school's active categories; an invalid
 * request is reported so the controller can refuse it instead of guessing.
 */
export const resolveGradebookCategory = async ({
    schoolId,
    academicYear = null,
    requested = null,
    fallback = DEFAULT_GENERAL_TEST_CATEGORY
}) => {
    const keys = await activeCategoryKeys(schoolId, academicYear);
    const requestedKey = normalizeGradebookCategoryKey(requested);

    if (requestedKey) {
        return keys.includes(requestedKey)
            ? { category: requestedKey, isValid: true }
            : { category: null, isValid: false };
    }

    const fallbackKey = normalizeGradebookCategoryKey(fallback);
    const category = keys.includes(fallbackKey) ? fallbackKey : keys[0] || null;
    return { category, isValid: true };
};