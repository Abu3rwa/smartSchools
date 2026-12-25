// Which SkillPath questions a student may practise on their own.
// A pack belongs to the grades written on it. A pack with no grade belongs to
// nobody yet: students never see it, and its teacher is asked to choose one.
import Class from '../../models/Class.js';

const EASTERN_DIGITS = /[\u0660-\u0669\u06F0-\u06F9]/g;
const toWesternDigits = (value) => String(value ?? '').replace(EASTERN_DIGITS, (digit) => {
    const code = digit.charCodeAt(0);
    return String(code >= 0x06F0 ? code - 0x06F0 : code - 0x0660);
});

// Grades were typed by hand for a long time: "5", "Grade 5", "5-R", "3-5".
export const gradesFromText = (value) => {
    const text = toWesternDigits(value).trim();
    if (!text) return [];
    const range = text.match(/(?:^|\D)(\d{1,2})\s*(?:-|–|to)\s*(?:grade\s*)?(\d{1,2})(?!\d)/i);
    if (range) {
        const from = Number(range[1]);
        const to = Number(range[2]);
        if (from >= 1 && to <= 12 && from <= to) {
            return Array.from({ length: to - from + 1 }, (_, index) => from + index);
        }
    }
    return [...new Set((text.match(/\d{1,2}/g) || []).map(Number).filter((grade) => grade >= 1 && grade <= 12))];
};

export const packGrades = (pack) => [...new Set(
    (Array.isArray(pack?.gradeLevels) ? pack.gradeLevels : []).flatMap(gradesFromText)
)];

export const packNeedsGrade = (pack) => packGrades(pack).length === 0;

export const packFitsGrades = (pack, grades) => {
    const wanted = new Set((grades || []).map(Number));
    return packGrades(pack).some((grade) => wanted.has(grade));
};

export const studentClassIds = (student) => [...new Set(
    [student?.currentClass, ...(student?.enrolledClasses || [])].filter(Boolean).map(String)
)];

// The current class decides the grade. Old enrolments stay on a student after
// they move up, so they only count when there is no current class.
export const studentGrades = async (student, { schoolId, ClassModel = Class } = {}) => {
    const ids = studentClassIds(student);
    if (ids.length === 0) return [];
    const classes = await ClassModel.find({ _id: { $in: ids }, ...(schoolId ? { school: schoolId } : {}) })
        .select('grade isActive')
        .lean();
    const current = classes.find((row) => String(row._id) === String(student.currentClass || ''));
    if (current) return [Number(current.grade)].filter(Boolean);
    return [...new Set(classes.filter((row) => row.isActive !== false).map((row) => Number(row.grade)).filter(Boolean))];
};
