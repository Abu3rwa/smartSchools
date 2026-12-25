// Which classes and subjects a teacher or an admin may work with in SkillPath.
import mongoose from 'mongoose';
import Class from '../../models/Class.js';
import Student from '../../models/Student.js';
import Subject from '../../models/Subject.js';
import { getTeacherAssignments, resolveTeacherProfile } from '../../helpers/teacherScoping.js';
import { resolveSchoolAcademicYear } from '../../utils/academicYear.js';

export class SkillpathError extends Error {
    constructor(status, code, message) {
        super(message);
        this.name = 'SkillpathError';
        this.status = status;
        this.code = code;
    }
}
export const fail = (status, code, message) => { throw new SkillpathError(status, code, message); };

export const isSchoolAdmin = (req) => ['admin', 'super_admin'].includes(req.user?.role);

const teacherPairs = async (req) => {
    const teacher = await resolveTeacherProfile(req);
    if (!teacher) return null;
    const pairs = await getTeacherAssignments(teacher._id);
    return { teacher, pairs };
};

// A class teacher sees every subject of their class, as elsewhere in the app.
export const listTeachingClasses = async (req) => {
    const admin = isSchoolAdmin(req);
    const own = admin ? null : await teacherPairs(req);
    if (!admin && !own) return [];
    const wanted = new Map();
    (own?.pairs || []).forEach(({ classId, subjectId }) => {
        const key = String(classId);
        wanted.set(key, (wanted.get(key) || new Set()).add(String(subjectId)));
    });
    const year = req.schoolAcademicYear || resolveSchoolAcademicYear(req.school || {});
    const classes = await Class.find({ school: req.schoolId, isActive: { $ne: false } })
        .select('name section grade academicYear subjects classTeacher')
        .lean();
    const current = classes.filter((row) => row.academicYear === year);
    const mine = (current.length > 0 ? current : classes)
        .map((row) => {
            const all = (row.subjects || []).map((entry) => String(entry.subject));
            const isClassTeacher = own && String(row.classTeacher || '') === String(own.teacher._id);
            const subjectIds = admin || isClassTeacher ? all : [...(wanted.get(String(row._id)) || [])];
            return { row, subjectIds: [...new Set([...subjectIds, ...(isClassTeacher ? wanted.get(String(row._id)) || [] : [])])] };
        })
        .filter(({ subjectIds }) => subjectIds.length > 0);
    const subjects = await Subject.find({ _id: { $in: [...new Set(mine.flatMap(({ subjectIds }) => subjectIds))] } })
        .select('name nameAr')
        .lean();
    const subjectById = new Map(subjects.map((subject) => [String(subject._id), subject]));
    return mine
        .map(({ row, subjectIds }) => ({
            _id: String(row._id),
            name: row.name,
            section: row.section || '',
            grade: Number(row.grade),
            subjects: subjectIds
                .map((id) => subjectById.get(id))
                .filter(Boolean)
                .map((subject) => ({ _id: String(subject._id), name: subject.name, nameAr: subject.nameAr || '' }))
                .sort((a, b) => a.name.localeCompare(b.name))
        }))
        .filter((row) => row.subjects.length > 0)
        .sort((a, b) => a.grade - b.grade || a.name.localeCompare(b.name));
};

/** The class and subject of a request, or a clear refusal. */
export const requireTeaching = async (req, classId, subjectId) => {
    if (!mongoose.isValidObjectId(classId) || !mongoose.isValidObjectId(subjectId)) {
        fail(400, 'CHOOSE_CLASS', 'Choose a class and a subject first.');
    }
    const [classDoc, subject] = await Promise.all([
        Class.findOne({ _id: classId, school: req.schoolId }).select('name section grade academicYear subjects classTeacher createdAt').lean(),
        Subject.findOne({ _id: subjectId, school: req.schoolId }).select('name nameAr').lean()
    ]);
    if (!classDoc || !subject) fail(404, 'CLASS_NOT_FOUND', 'This class or subject was not found.');
    if (!isSchoolAdmin(req)) {
        const own = await teacherPairs(req);
        const allowed = own && (
            String(classDoc.classTeacher || '') === String(own.teacher._id)
            || own.pairs.some((pair) => String(pair.classId) === String(classId) && String(pair.subjectId) === String(subjectId))
        );
        if (!allowed) fail(403, 'NOT_YOUR_CLASS', 'You are not assigned to this class and subject.');
    }
    return { classDoc, subject };
};

export const activeStudentsOf = (classId, schoolId) => Student.find({
    school: schoolId,
    status: 'active',
    $or: [{ currentClass: classId }, { enrolledClasses: classId }]
}).select('_id firstName lastName currentClass enrolledClasses').lean();
