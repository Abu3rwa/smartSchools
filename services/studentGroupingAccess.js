/**
 * Who may open the groups of a class, and which of its subjects. Every grouping
 * endpoint asks here, so a class or standard of another school, or a subject
 * the teacher does not teach, is never read.
 */

import { assertCondition } from './curriculum/curriculumErrors.js';
import { assertClassSubjectStaffAccess } from './curriculumLoop/unitLookup.js';
import { resolveTeacherProfile, isTeacherAuthorizedForClassSubject } from '../helpers/teacherScoping.js';
import Class from '../models/Class.js';
import Standard from '../models/Standard.js';
import StandardAssignment from '../models/StandardAssignment.js';

const toId = (value) => (value ? String(value?._id || value) : '');

export const createStudentGroupingAccess = ({
    models = { Class, Standard, StandardAssignment },
    resolveTeacher = resolveTeacherProfile,
    canTeach = isTeacherAuthorizedForClassSubject
} = {}) => {
    const loadClass = async ({ req, classId }) => {
        const classDoc = await models.Class.findOne({ _id: classId, school: req.schoolId })
            .select('subjects academicYear')
            .lean();
        assertCondition(classDoc, 404, 'Class not found');
        return classDoc;
    };

    /** The subjects of the class this person may see; one when a subject is asked for. */
    const loadSubjects = async ({ req, classId, subjectId = '' }) => {
        const classDoc = await loadClass({ req, classId });
        if (subjectId) {
            await assertClassSubjectStaffAccess({ req, classId, subjectId, resolveTeacher, canTeach });
            return { classDoc, subjectIds: [toId(subjectId)] };
        }

        let subjectIds = (classDoc.subjects || []).map((entry) => toId(entry.subject || entry));
        if (subjectIds.length === 0) {
            subjectIds = await models.StandardAssignment.distinct('subject', {
                school: req.schoolId, class: classId, isActive: true
            });
        }
        subjectIds = [...new Set(subjectIds.map(toId).filter(Boolean))];
        if (req.user.role !== 'teacher') return { classDoc, subjectIds };

        const teacher = await resolveTeacher(req);
        assertCondition(teacher, 403, 'Teacher profile not found');
        const allowed = await Promise.all(subjectIds.map((id) => canTeach(teacher._id, classId, id)));
        const taught = subjectIds.filter((_, index) => allowed[index]);
        assertCondition(taught.length > 0 || subjectIds.length === 0, 403, 'You are not assigned to this class');
        return { classDoc, subjectIds: taught };
    };

    /** One standard of the school, for a class whose subject this person teaches. */
    const loadStandard = async ({ req, classId, standardId }) => {
        const standard = await models.Standard.findOne({ _id: standardId, school: req.schoolId })
            .select('subject')
            .lean();
        assertCondition(standard, 404, 'Standard not found');
        const { classDoc } = await loadSubjects({ req, classId, subjectId: toId(standard.subject) });
        return { classDoc, subjectId: toId(standard.subject) };
    };

    /** Saved reports a teacher may open: their own, and those about a subject they teach. */
    const reportFilter = async ({ req, classId }) => {
        const { subjectIds } = await loadSubjects({ req, classId });
        if (req.user.role !== 'teacher') return {};
        return { $or: [{ generatedBy: req.user._id }, { subject: { $in: subjectIds } }] };
    };

    return { loadSubjects, loadStandard, reportFilter };
};

export const studentGroupingAccess = createStudentGroupingAccess();
