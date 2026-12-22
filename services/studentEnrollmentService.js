import Class from '../models/Class.js';
import { enrolledClassesAfterMove } from '../helpers/classMoves.js';

const toId = (value) => (value ? String(value._id ?? value) : '');

/** The history row for the class a student is leaving, or null when they have none. */
export const buildHistoryEntry = (student, leftAt = new Date()) => {
    const classId = toId(student?.currentClass);
    if (!classId || !student.academicYear) return null;
    return { academicYear: student.academicYear, class: classId, leftAt };
};

/**
 * The database update that puts a student in a class: class, year, department,
 * class list and the history of the class they leave. `student` needs
 * currentClass, academicYear, department and enrolledClasses.
 */
export const buildClassMoveUpdate = async ({ schoolId, student, toClass, leftAt }) => {
    const set = {
        currentClass: toClass._id,
        academicYear: toClass.academicYear || student.academicYear,
        department: toClass.department || student.department || null
    };
    const update = { $set: set };

    const nextClasses = await enrolledClassesAfterMove({ schoolId, student, toClass: toClass._id });
    if (nextClasses) set.enrolledClasses = nextClasses;
    else update.$addToSet = { enrolledClasses: toClass._id };

    const movesClass = toId(student.currentClass) !== toId(toClass);
    const movesYear = set.academicYear !== student.academicYear;
    const entry = movesClass || movesYear ? buildHistoryEntry(student, leftAt) : null;
    if (entry) update.$push = { classEnrollmentHistory: { $each: [entry], $position: 0 } };
    return update;
};

export const findSchoolClass = ({ schoolId, classId }) => Class.findOne({ _id: classId, school: schoolId })
    .select('_id name grade section academicYear department capacity isActive')
    .lean();
