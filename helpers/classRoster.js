import Class from '../models/Class.js';
import Student from '../models/Student.js';

const toId = (value) => (value ? String(value._id ?? value) : '');

/**
 * The class a student finished a given academic year in. History is stored
 * newest first, so the first entry for the year is the last class they held.
 * Moves made before history was always written fall back to the class list.
 */
const finishedYearInClass = (student, classId, academicYear) => {
    const entry = (student.classEnrollmentHistory || []).find((row) => row.academicYear === academicYear);
    if (entry) return toId(entry.class) === classId;
    return (student.enrolledClasses || []).some((id) => toId(id) === classId);
};

/**
 * Students who were in one of these classes when its year ended and have since
 * moved to another academic year (promoted, repeating or graduated), keyed by
 * student id with the class they finished that year in.
 */
export const findMovedOnStudents = async ({ schoolId, classIds }) => {
    const ids = [...new Set((classIds || []).map(toId).filter(Boolean))];
    if (ids.length === 0) return new Map();
    const classes = await Class.find({ school: schoolId, _id: { $in: ids } }).select('academicYear').lean();
    const years = [...new Set(classes.map((row) => row.academicYear).filter(Boolean))];
    if (years.length === 0) return new Map();

    const candidates = await Student.find({
        school: schoolId,
        // One class-year is the normal case and lets the database skip everyone still in it.
        ...(years.length === 1 ? { academicYear: { $ne: years[0] } } : {}),
        $or: [{ 'classEnrollmentHistory.class': { $in: ids } }, { enrolledClasses: { $in: ids } }]
    })
        .select('academicYear classEnrollmentHistory.class classEnrollmentHistory.academicYear enrolledClasses')
        .lean();

    const movedOn = new Map();
    for (const student of candidates) {
        const finished = classes.find((row) => (
            row.academicYear
            && row.academicYear !== student.academicYear
            && finishedYearInClass(student, toId(row), row.academicYear)
        ));
        if (finished) movedOn.set(toId(student), toId(finished));
    }
    return movedOn;
};

const rosterFilter = (classMatch, movedOn, status = 'active') => {
    const current = { currentClass: classMatch, status };
    if (movedOn.size === 0) return current;
    return { $or: [current, { _id: { $in: [...movedOn.keys()] } }] };
};

/**
 * One rule for "the students of this class", shared by the gradebook,
 * assignments, report cards and standards screens: the active students in it
 * now, plus everyone who finished its year there and has moved on.
 */
export const classRosterFilter = async ({ schoolId, classId, status }) => (
    rosterFilter(classId, await findMovedOnStudents({ schoolId, classIds: [classId] }), status)
);

/** The same rule across several classes, with the class each student belongs to. */
export const classRostersFilter = async ({ schoolId, classIds }) => {
    const movedOn = await findMovedOnStudents({ schoolId, classIds });
    return {
        filter: rosterFilter({ $in: classIds }, movedOn),
        classIdOf: (student) => movedOn.get(toId(student)) || toId(student.currentClass)
    };
};
