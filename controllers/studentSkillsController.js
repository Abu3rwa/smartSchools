import Student from '../models/Student.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { getMySkills } from '../services/studentSkillsService.js';
import { resolveAcademicYearForRequest } from '../helpers/academicYearScope.js';

/** The signed-in student's own report levels, one subject at a time. */
export const getMySkillLevels = asyncHandler(async (req, res) => {
    const academicYear = resolveAcademicYearForRequest(req);
    const student = await Student.findOne({
        user: req.user._id,
        school: req.schoolId,
        academicYear,
        status: 'active'
    }).select('_id currentClass').lean();
    if (!student) {
        return res.status(404).json({ success: false, message: 'Student profile not found' });
    }

    const data = await getMySkills({
        schoolId: req.schoolId,
        school: req.school,
        schoolAcademicYear: req.schoolAcademicYear,
        student,
        academicYear,
        subjectId: String(req.query?.subjectId || '')
    });
    return res.json({ success: true, data });
});
