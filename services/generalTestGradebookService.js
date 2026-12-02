import Grade from '../models/Grade.js';
import logger from '../utils/logger.js';
import { isAssessmentResultVisible } from './assessment/resultVisibility.js';
import { resolveSemesterForDate } from './gradebookConfigService.js';
import {
    gradeTypeFromGradebookCategory,
    normalizeGradebookCategoryKey
} from '../utils/gradebookCategories.js';

const toId = (value) => {
    const id = value?._id || value;
    return id ? String(id) : '';
};

/**
 * A General test is the only assessment kind that also belongs to a gradebook
 * category, which is what makes its score show up in the category gradebook.
 */
export const isGradebookCategoryTest = (assignment) =>
    Boolean(normalizeGradebookCategoryKey(assignment?.gradebookCategory));

const buildGradeFields = ({ schoolId, assignment, entry, category }) => ({
    school: schoolId,
    student: entry.student,
    standardAssignment: toId(assignment._id),
    class: toId(assignment.class),
    subject: toId(assignment.subject),
    teacher: toId(assignment.teacher),
    academicYear: assignment.academicYear,
    gradeType: gradeTypeFromGradebookCategory(category),
    category,
    date: entry.submittedAt || assignment.dueDate || new Date(),
    marks: entry.score,
    maxMarks: entry.maxScore,
    title: assignment.title || 'General Test',
    description: assignment.instructions || '',
    gradingSource: 'standard_test'
});

const isDuplicateKeyError = (error) => error?.code === 11000;

/**
 * Keep the category gradebook in step with a General test's released score.
 * Returns null when the score is withheld, the marks are not final, or the
 * assignment is not a category-based test — in those cases no Grade may exist.
 */
export const syncGeneralTestGrade = async ({ schoolId, assignment, entry }) => {
    if (!schoolId || !assignment || !entry) return null;

    const category = normalizeGradebookCategoryKey(assignment.gradebookCategory);
    if (!category) return null;
    // A partial in-progress score (or a withheld one) must not reach the gradebook.
    if (entry.status !== 'released' && entry.status !== 'submitted') return null;
    if (Number(entry.metadata?.pendingReviewCount || 0) > 0) return null;
    if (!isAssessmentResultVisible(assignment.assessmentConfig || {}, entry)) return null;
    if (!assignment.academicYear) {
        logger.warn('general_test_grade_skipped_missing_year', {
            assignmentId: toId(assignment._id)
        });
        return null;
    }

    const marks = Number(entry.score);
    const maxMarks = Number(entry.maxScore);
    const studentId = toId(entry.student);
    if (!studentId || !Number.isFinite(marks) || !Number.isFinite(maxMarks) || maxMarks <= 0) {
        return null;
    }

    const fields = buildGradeFields({
        schoolId,
        assignment,
        // The hook may hand over a lean entry; normalise the two ids it needs.
        entry: { ...entry, student: studentId },
        category
    });
    fields.marks = Math.min(Math.max(marks, 0), maxMarks);

    const filter = {
        school: schoolId,
        standardAssignment: toId(assignment._id),
        student: studentId
    };

    try {
        // Grade requires month and semester, and schema validation runs before the
        // model's pre-save hook can fill them, so a new row must carry them already.
        fields.month = new Date(fields.date).getMonth() + 1;
        fields.semester = await resolveSemesterForDate(schoolId, fields.date);

        const existing = await Grade.findOne(filter).select('_id').lean();
        if (existing) {
            return await Grade.findByIdAndUpdate(existing._id, { $set: fields }, { new: true, runValidators: true });
        }
        // A new row is saved as a document so the model's pre-save hook still runs.
        return await new Grade(fields).save();
    } catch (error) {
        if (isDuplicateKeyError(error)) {
            return Grade.findOneAndUpdate(filter, { $set: fields }, { new: true, runValidators: true });
        }
        logger.error('general_test_grade_sync_failed', {
            assignmentId: toId(assignment._id),
            studentId,
            error: error?.message || String(error)
        });
        return null;
    }
};