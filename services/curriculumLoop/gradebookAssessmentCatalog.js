import mongoose from 'mongoose';
import { assertCondition } from '../curriculum/curriculumErrors.js';
import { assertClassSubjectStaffAccess } from './unitLookup.js';
import { resolveTeacherProfile, isTeacherAuthorizedForClassSubject } from '../../helpers/teacherScoping.js';
import Grade from '../../models/Grade.js';
import AssessmentStandardMap from '../../models/AssessmentStandardMap.js';

const MAX_CATALOG_ASSESSMENTS = 500;

const toObjectId = (value) => new mongoose.Types.ObjectId(String(value));

const catalogFilter = ({ schoolId, classId, subjectId, academicYear }) => ({
    school: toObjectId(schoolId),
    class: toObjectId(classId),
    subject: toObjectId(subjectId),
    academicYear,
    assessmentGroupId: { $nin: [null, ''] }
});

const aggregationStages = (filter) => ([
    { $match: filter },
    // Sorting first keeps the group's title/marks taken from the latest row.
    { $sort: { assessmentGroupId: 1, date: 1 } },
    {
        $group: {
            _id: '$assessmentGroupId',
            title: { $last: '$title' },
            category: { $last: '$category' },
            gradeType: { $last: '$gradeType' },
            date: { $max: '$date' },
            maxMarks: { $max: '$maxMarks' },
            students: { $addToSet: '$student' }
        }
    },
    {
        $project: {
            _id: 0,
            assessmentGroupId: '$_id',
            title: 1,
            category: 1,
            gradeType: 1,
            date: 1,
            maxMarks: 1,
            studentCount: { $size: '$students' }
        }
    },
    { $sort: { date: -1 } },
    { $limit: MAX_CATALOG_ASSESSMENTS }
]);

const toCatalogRow = (row, taggedGroupIds) => {
    const assessmentGroupId = String(row.assessmentGroupId || '');
    return {
        assessmentGroupId,
        title: String(row.title || row.category || row.gradeType || ''),
        date: row.date || null,
        gradeType: String(row.gradeType || ''),
        category: String(row.category || ''),
        maxMarks: Number(row.maxMarks) || 0,
        studentCount: Number(row.studentCount) || 0,
        hasStandards: taggedGroupIds.has(assessmentGroupId)
    };
};

/**
 * Read-only list of a class's gradebook quizzes (one row per
 * assessmentGroupId) for the unit hub's assessment picker.
 */
export const createGradebookAssessmentCatalog = ({
    GradeModel = Grade,
    MappingModel = AssessmentStandardMap,
    resolveTeacher = resolveTeacherProfile,
    canTeach = isTeacherAuthorizedForClassSubject
} = {}) => {
    const listAssessments = async ({ req, classId, subjectId, academicYear }) => {
        await assertClassSubjectStaffAccess({ req, classId, subjectId, resolveTeacher, canTeach });

        const year = String(academicYear || req?.academicYear || '').trim();
        assertCondition(year, 400, 'Academic year is required', { code: 'ACADEMIC_YEAR_REQUIRED' });

        const grouped = await GradeModel.aggregate(aggregationStages(catalogFilter({
            schoolId: req.schoolId,
            classId,
            subjectId,
            academicYear: year
        })));

        const groupIds = grouped
            .map((row) => String(row.assessmentGroupId || ''))
            .filter(Boolean);

        const mappings = groupIds.length
            ? await MappingModel.find({
                school: req.schoolId,
                class: classId,
                subject: subjectId,
                academicYear: year,
                assessmentGroupId: { $in: groupIds }
            }).select('assessmentGroupId standards').lean()
            : [];

        const taggedGroupIds = new Set(
            mappings
                .filter((mapping) => Array.isArray(mapping.standards) && mapping.standards.length > 0)
                .map((mapping) => String(mapping.assessmentGroupId))
        );

        return { assessments: grouped.map((row) => toCatalogRow(row, taggedGroupIds)) };
    };

    return { listAssessments };
};

export const gradebookAssessmentCatalog = createGradebookAssessmentCatalog();
