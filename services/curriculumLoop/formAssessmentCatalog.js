import mongoose from 'mongoose';
import { assertCondition } from '../curriculum/curriculumErrors.js';
import { assertClassSubjectStaffAccess } from './unitLookup.js';
import { resolveTeacherProfile, isTeacherAuthorizedForClassSubject } from '../../helpers/teacherScoping.js';
import Assignment from '../../models/Assignment.js';
import GoogleFormSubmission from '../../models/GoogleFormSubmission.js';
import GoogleFormQuestionStandard from '../../models/GoogleFormQuestionStandard.js';

const MAX_CATALOG_FORMS = 200;

const toObjectId = (value) => new mongoose.Types.ObjectId(String(value));

const formFilter = ({ schoolId, classId, subjectId, academicYear }) => ({
    school: toObjectId(schoolId),
    class: toObjectId(classId),
    subject: toObjectId(subjectId),
    academicYear,
    assignmentTypeKey: 'google_form',
    status: { $ne: 'draft' }
});

/**
 * Read-only list of a class's Google Form quizzes for the unit hub's
 * assessment picker, with how many questions already carry a standard tag.
 */
export const createFormAssessmentCatalog = ({
    AssignmentModel = Assignment,
    SubmissionModel = GoogleFormSubmission,
    TagModel = GoogleFormQuestionStandard,
    resolveTeacher = resolveTeacherProfile,
    canTeach = isTeacherAuthorizedForClassSubject
} = {}) => {
    const listAssessments = async ({ req, classId, subjectId, academicYear }) => {
        await assertClassSubjectStaffAccess({ req, classId, subjectId, resolveTeacher, canTeach });

        const year = String(academicYear || req?.academicYear || '').trim();
        assertCondition(year, 400, 'Academic year is required', { code: 'ACADEMIC_YEAR_REQUIRED' });

        const assignments = await AssignmentModel.find(formFilter({
            schoolId: req.schoolId,
            classId,
            subjectId,
            academicYear: year
        }))
            .select('_id title assignedDate dueDate status metadata.googleForm.questions')
            .sort({ assignedDate: -1 })
            .limit(MAX_CATALOG_FORMS)
            .lean();
        if (assignments.length === 0) return { assessments: [] };

        const assignmentIds = assignments.map((assignment) => assignment._id);
        const [submissionCounts, tagRows] = await Promise.all([
            SubmissionModel.aggregate([
                { $match: { school: toObjectId(req.schoolId), assignment: { $in: assignmentIds } } },
                { $group: { _id: '$assignment', students: { $addToSet: '$student' } } }
            ]),
            TagModel.find({ school: req.schoolId, assignment: { $in: assignmentIds } })
                .select('assignment questionId')
                .lean()
        ]);

        const submissionCountByAssignment = new Map(
            submissionCounts.map((row) => [String(row._id), (row.students || []).length])
        );
        const taggedCountByAssignment = new Map();
        for (const tag of tagRows) {
            const key = String(tag.assignment);
            taggedCountByAssignment.set(key, (taggedCountByAssignment.get(key) || 0) + 1);
        }

        return {
            assessments: assignments.map((assignment) => {
                const id = String(assignment._id);
                const questions = Array.isArray(assignment.metadata?.googleForm?.questions)
                    ? assignment.metadata.googleForm.questions
                    : [];
                return {
                    assignmentId: id,
                    title: String(assignment.title || ''),
                    date: assignment.assignedDate || null,
                    dueDate: assignment.dueDate || null,
                    status: String(assignment.status || ''),
                    questionCount: questions.length,
                    taggedQuestionCount: taggedCountByAssignment.get(id) || 0,
                    submissionCount: submissionCountByAssignment.get(id) || 0
                };
            })
        };
    };

    return { listAssessments };
};

export const formAssessmentCatalog = createFormAssessmentCatalog();
