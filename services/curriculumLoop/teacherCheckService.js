import { assertCondition } from '../curriculum/curriculumErrors.js';
import { assertClassSubjectStaffAccess } from './unitLookup.js';
import { supportSettleService } from './supportSettleService.js';
import { listClassStudents } from '../classworkSelfCheckService.js';
import { resolveTeacherProfile, isTeacherAuthorizedForClassSubject } from '../../helpers/teacherScoping.js';
import Standard from '../../models/Standard.js';
import StandardTeacherCheck from '../../models/StandardTeacherCheck.js';

const toId = (value) => (value ? String(value) : '');

const serialize = (doc = {}) => ({
    id: toId(doc._id),
    studentId: toId(doc.student),
    standardId: toId(doc.standard),
    score: Number(doc.score),
    countsYear: doc.countsYear === true,
    updatedAt: doc.updatedAt || doc.createdAt || null
});

/**
 * The teacher's quick 0–4 judgement for one student × standard. Saving again
 * replaces the previous check, so the latest judgement is the one the engine
 * reads. Teaching-status only unless the teacher opted it into the year level.
 */
export const createTeacherCheckService = ({
    models = { Standard, StandardTeacherCheck },
    loadRoster = listClassStudents,
    assertAccess = assertClassSubjectStaffAccess,
    resolveTeacher = resolveTeacherProfile,
    canTeach = isTeacherAuthorizedForClassSubject,
    settle = (payload) => supportSettleService.settleAfterTeacherCheck(payload)
} = {}) => {
    const saveCheck = async ({
        req,
        classId,
        subjectId,
        academicYear,
        studentId,
        standardId,
        score,
        countsYear = false
    }) => {
        await assertAccess({ req, classId, subjectId, resolveTeacher, canTeach });
        assertCondition(academicYear, 400, 'An academic year is required', { code: 'TEACHER_CHECK_SCOPE_REQUIRED' });

        const value = Number(score);
        assertCondition(Number.isInteger(value) && value >= 0 && value <= 4, 400, 'The score must be 0 to 4', {
            code: 'TEACHER_CHECK_INVALID_SCORE'
        });

        const roster = await loadRoster({ schoolId: req.schoolId, classId });
        const inClass = roster.some((student) => toId(student._id) === toId(studentId));
        assertCondition(inClass, 404, 'The student is not in this class', { code: 'STUDENT_NOT_IN_CLASS' });

        const standard = await models.Standard.findOne({
            _id: standardId,
            school: req.schoolId,
            subject: subjectId
        }).select('_id').lean();
        assertCondition(standard, 404, 'The standard was not found', { code: 'STANDARD_NOT_FOUND' });

        const doc = await models.StandardTeacherCheck.findOneAndUpdate(
            {
                school: req.schoolId,
                class: classId,
                subject: subjectId,
                academicYear,
                student: studentId,
                standard: standardId
            },
            {
                $set: {
                    score: value,
                    countsYear: countsYear === true,
                    createdBy: req.user?._id || null
                }
            },
            { upsert: true, new: true, setDefaultsOnInsert: true }
        );

        // A paper quiz that counts on the report card can finish this student's support.
        await settle({
            schoolId: req.schoolId, school: req.school, actorId: req.user?._id,
            classId, subjectId, academicYear, studentId, standardId
        });

        return serialize(doc);
    };

    return { saveCheck };
};

export const teacherCheckService = createTeacherCheckService();

export default teacherCheckService;
