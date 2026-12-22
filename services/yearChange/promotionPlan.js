import mongoose from 'mongoose';
import Class from '../../models/Class.js';
import Student from '../../models/Student.js';
import StudentPromotionDecision from '../../models/StudentPromotionDecision.js';
import { isValidAcademicYear } from '../../utils/academicYear.js';

const LAST_GRADE = 12;
const SCOPES = ['all', 'grade', 'selected'];

const toId = (value) => (value ? String(value._id ?? value) : '');
const badRequest = (message) => Object.assign(new Error(message), { statusCode: 400 });

const readOptions = (options = {}) => {
    const scope = SCOPES.includes(options.scope) ? options.scope : 'all';
    const sourceGrade = Number(options.sourceGrade);
    const studentIds = Array.isArray(options.studentIds)
        ? [...new Set(options.studentIds.map((value) => String(value || '').trim()).filter(Boolean))]
        : [];
    if (scope === 'grade' && !(Number.isInteger(sourceGrade) && sourceGrade >= 1 && sourceGrade <= LAST_GRADE)) {
        throw badRequest('A grade between 1 and 12 is required when promotion scope is grade');
    }
    if (scope === 'selected' && studentIds.length === 0) {
        throw badRequest('Select at least one student when promotion scope is selected');
    }
    if (studentIds.some((id) => !mongoose.isValidObjectId(id))) {
        throw badRequest('One or more selected student IDs are invalid');
    }
    return {
        scope,
        sourceGrade,
        studentIds,
        graduateGrade: Math.max(1, Math.min(LAST_GRADE, Number(options.graduateGrade) || LAST_GRADE)),
        defaultSection: String(options.defaultSection || 'A').substring(0, 10)
    };
};

const latestDecisions = async ({ schoolId, fromAcademicYear, studentIds }) => {
    const rows = await StudentPromotionDecision.find({
        school: schoolId,
        sourceAcademicYear: fromAcademicYear,
        student: { $in: studentIds }
    })
        .select('student decisionType approvalStatus targetClass')
        .sort({ createdAt: -1 })
        .lean();
    const byStudent = new Map();
    for (const row of rows) {
        if (!byStudent.has(toId(row.student))) byStudent.set(toId(row.student), row);
    }
    return byStudent;
};

/** What the Promotion Center decided; with no decision the student goes up a grade. */
const actionFor = ({ decision, grade, graduateGrade }) => {
    if (decision?.decisionType === 'hold_review') return { action: 'stay', reason: 'on_hold' };
    if (decision && decision.approvalStatus !== 'approved') return { action: 'stay', reason: 'decision_not_approved' };
    if (decision?.decisionType === 'retain') return { action: 'retain' };
    if (grade >= graduateGrade) return { action: 'graduate' };
    return { action: 'promote' };
};

/**
 * Works out what happens to each student. The preview and the real run both use
 * this plan, so what the admin approves is what is done.
 */
export const buildPromotionPlan = async ({ schoolId, fromAcademicYear, toAcademicYear, options }) => {
    if (!fromAcademicYear || !toAcademicYear) throw badRequest('fromAcademicYear and toAcademicYear are required');
    if (!isValidAcademicYear(fromAcademicYear) || !isValidAcademicYear(toAcademicYear)) {
        throw badRequest('Academic years must be in YYYY-YYYY format (consecutive years)');
    }
    if (toAcademicYear <= fromAcademicYear) throw badRequest('The new academic year must come after the previous one');
    const settings = readOptions(options);

    const [sourceClasses, targetClasses] = await Promise.all([
        Class.find({ school: schoolId, academicYear: fromAcademicYear })
            .select('name grade section academicYear department').lean(),
        Class.find({ school: schoolId, academicYear: toAcademicYear, isActive: { $ne: false } })
            .select('name grade section academicYear department capacity').lean()
    ]);

    const inScope = settings.scope === 'grade'
        ? sourceClasses.filter((row) => row.grade === settings.sourceGrade)
        : sourceClasses;
    const sourceById = new Map(inScope.map((row) => [toId(row), row]));
    const studentQuery = {
        school: schoolId,
        academicYear: fromAcademicYear,
        status: 'active',
        currentClass: { $in: inScope.map((row) => row._id) }
    };
    if (settings.scope === 'selected') studentQuery._id = { $in: settings.studentIds };
    const students = await Student.find(studentQuery)
        .select('firstName lastName studentId currentClass academicYear department status enrolledClasses')
        .sort({ firstName: 1, lastName: 1 })
        .lean();
    if (settings.scope === 'selected' && students.length !== settings.studentIds.length) {
        throw badRequest('One or more selected students are not active in the chosen academic year');
    }

    const [decisions, enrolledCounts] = await Promise.all([
        latestDecisions({ schoolId, fromAcademicYear, studentIds: students.map((row) => row._id) }),
        Promise.all(targetClasses.map((row) => Student.countDocuments({
            school: schoolId,
            status: 'active',
            currentClass: row._id
        })))
    ]);
    const seatsTaken = new Map(targetClasses.map((row, index) => [toId(row), enrolledCounts[index]]));
    const targetById = new Map(targetClasses.map((row) => [toId(row), row]));
    const findTarget = (grade, section) => targetClasses.find((row) => row.grade === grade && row.section === section)
        || targetClasses.find((row) => row.grade === grade && row.section === settings.defaultSection);

    const rows = students.map((student) => {
        const fromClass = sourceById.get(toId(student.currentClass));
        const decision = decisions.get(toId(student));
        const { action, reason } = actionFor({
            decision,
            grade: fromClass.grade,
            graduateGrade: settings.graduateGrade
        });
        const row = { student, fromClass, toClass: null, action, reason: reason || null };
        if (action === 'stay' || action === 'graduate') return row;

        const grade = action === 'retain' ? fromClass.grade : fromClass.grade + 1;
        const toClass = targetById.get(toId(decision?.targetClass)) || findTarget(grade, fromClass.section);
        if (!toClass) return { ...row, action: 'stay', reason: 'no_class', neededGrade: grade };
        const taken = seatsTaken.get(toId(toClass));
        if (Number(toClass.capacity) > 0 && taken >= Number(toClass.capacity)) {
            return { ...row, action: 'stay', reason: 'class_full', toClass };
        }
        seatsTaken.set(toId(toClass), taken + 1);
        return { ...row, toClass };
    });

    const counts = { promote: 0, retain: 0, graduate: 0, stay: 0 };
    for (const row of rows) counts[row.action] += 1;
    return { fromAcademicYear, toAcademicYear, scope: settings.scope, rows, counts };
};

const rowForScreen = ({ student, fromClass, toClass, action, reason, neededGrade }) => ({
    studentId: toId(student),
    name: [student.firstName, student.lastName].filter(Boolean).join(' '),
    studentCode: student.studentId || '',
    fromClass: fromClass?.name || '',
    toClass: toClass?.name || '',
    action,
    reason,
    ...(neededGrade ? { neededGrade } : {})
});

export const describePlan = (plan) => ({
    fromAcademicYear: plan.fromAcademicYear,
    toAcademicYear: plan.toAcademicYear,
    scope: plan.scope,
    candidateCount: plan.rows.length,
    counts: plan.counts,
    rows: plan.rows.map(rowForScreen)
});
