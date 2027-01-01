import PlpGoal from '../../models/PlpGoal.js';
import PlpStudentRecord from '../../models/PlpStudentRecord.js';
import PlpTask from '../../models/PlpTask.js';
import Student from '../../models/Student.js';
import { canSeeGoal, growthError, openRecordFilter, requireClass } from './scopeService.js';

const toId = (value) => (value ? String(value._id || value) : '');

/** Every round of one student that this person may open, newest first. */
export const listStudentRecords = async ({ req, studentId }) => {
    const rows = await PlpStudentRecord.find({ ...await openRecordFilter(req), student: studentId })
        .select('academicYear month status cycle')
        .populate('cycle', 'title')
        .sort({ academicYear: -1, createdAt: -1 })
        .lean();
    return rows.map((row) => ({
        id: toId(row),
        academicYear: row.academicYear,
        month: row.month,
        status: row.status,
        round: row.cycle ? { id: toId(row.cycle), title: row.cycle.title || '' } : null
    }));
};

const notFound = () => growthError(404, 'This PLP record was not found.', 'RECORD_NOT_FOUND');

/** The goal an old address names, by itself or by one of its tasks. */
const findGoal = async ({ req, recordId, goalId, taskId }) => {
    const task = !goalId && taskId
        ? await PlpTask.findOne({ _id: taskId, school: req.schoolId, plpRecord: recordId }).select('plpGoal').lean()
        : null;
    const wanted = goalId || toId(task?.plpGoal);
    return wanted
        ? PlpGoal.findOne({ _id: wanted, school: req.schoolId, plpRecord: recordId }).select('goalType linkedSubjectId').lean()
        : null;
};

/**
 * The student and the goal behind an old record address, only for someone who
 * may read them. A subject teacher may follow a link to their own goal and to
 * nothing else in the record.
 */
export const findRecordPlace = async ({ req, recordId, goalId = '', taskId = '' }) => {
    const record = await PlpStudentRecord.findOne({ _id: recordId, school: req.schoolId })
        .select('student class academicYear').lean();
    if (!record) throw notFound();
    const student = await Student.findOne({ _id: record.student, school: req.schoolId }).select('currentClass').lean();
    if (!student) throw notFound();
    const [{ scope, classroom }, isOpen, goal] = await Promise.all([
        requireClass(req, toId(student.currentClass)),
        openRecordFilter(req).then((filter) => PlpStudentRecord.exists({ $and: [filter, { _id: recordId }] })),
        findGoal({ req, recordId, goalId, taskId })
    ]);
    const ownGoal = goal && toId(record.class) === classroom.id && canSeeGoal(classroom, goal);
    if (!isOpen && !ownGoal) throw growthError(403, 'You cannot open this PLP record.', 'RECORD_NOT_YOURS');
    return {
        recordId: toId(record),
        studentId: toId(student),
        classId: classroom.id,
        goalId: goal && canSeeGoal(classroom, goal) ? toId(goal) : '',
        // The goals page shows this school year. An older round opens as a record.
        isThisYear: record.academicYear === scope.academicYear && toId(record.class) === classroom.id
    };
};
