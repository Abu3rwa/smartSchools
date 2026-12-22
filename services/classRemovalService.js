import Student from '../models/Student.js';
import Teacher from '../models/Teacher.js';
import Assignment from '../models/Assignment.js';
import HomeworkAssignment from '../models/HomeworkAssignment.js';
import HomeworkSubmission from '../models/HomeworkSubmission.js';
import ReadingAssignment from '../models/ReadingAssignment.js';
import ReadingCompletion from '../models/ReadingCompletion.js';
import ReadingFluencyAttempt from '../models/ReadingFluencyAttempt.js';
import ReadingFluencyProgress from '../models/ReadingFluencyProgress.js';
import StandardAssignment from '../models/StandardAssignment.js';
import StandardQuestionPool from '../models/StandardQuestionPool.js';
import PracticeSession from '../models/PracticeSession.js';
import PracticeIntegrityEvent from '../models/PracticeIntegrityEvent.js';
import StandardsGradebookEntry from '../models/StandardsGradebookEntry.js';
import ReviewTask from '../models/ReviewTask.js';
import InterventionCase from '../models/InterventionCase.js';
import Grade from '../models/Grade.js';
import { withTransaction } from '../utils/withTransaction.js';

export const CLASS_DELETE_MODES = ['class_only', 'with_related_data'];

const loadAssignmentIds = async ({ schoolId, classId }) => {
    const scope = { school: schoolId, class: classId };
    const [assignments, homework, reading, standard] = await Promise.all([
        Assignment.find(scope).distinct('_id'),
        HomeworkAssignment.find(scope).distinct('_id'),
        ReadingAssignment.find(scope).distinct('_id'),
        StandardAssignment.find(scope).distinct('_id')
    ]);
    return { assignments, homework, reading, standard };
};

const gradeScope = ({ schoolId, classId, ids }) => ({
    school: schoolId,
    $or: [
        { class: classId },
        { assignment: { $in: ids.assignments } },
        { homeworkAssignment: { $in: ids.homework } }
    ]
});

/** What "delete with related data" would erase, so the admin sees it first. */
export const previewClassRemoval = async ({ schoolId, classDoc }) => {
    const classId = classDoc._id;
    const ids = await loadAssignmentIds({ schoolId, classId });
    const [students, grades, standardsResults] = await Promise.all([
        Student.countDocuments({ school: schoolId, currentClass: classId }),
        Grade.countDocuments(gradeScope({ schoolId, classId, ids })),
        StandardsGradebookEntry.countDocuments({
            school: schoolId,
            $or: [{ class: classId }, { assignment: { $in: ids.standard } }]
        })
    ]);
    return {
        className: classDoc.name,
        students,
        grades,
        standardsResults,
        assignments: ids.assignments.length + ids.homework.length + ids.reading.length + ids.standard.length
    };
};

/** Hides the class and keeps every record, student and teacher link. */
export const archiveClass = async (classDoc) => {
    classDoc.isActive = false;
    await classDoc.save();
};

const detachStudents = async ({ schoolId, classDoc, session }) => {
    const classId = classDoc._id;
    const leftAt = new Date();
    const students = await Student.find({ school: schoolId, currentClass: classId })
        .select('_id academicYear')
        .session(session)
        .lean();
    for (const student of students) {
        await Student.updateOne(
            { school: schoolId, _id: student._id },
            {
                $set: { currentClass: null },
                $push: {
                    classEnrollmentHistory: {
                        $each: [{ academicYear: student.academicYear || classDoc.academicYear, class: classId, leftAt }],
                        $position: 0
                    }
                }
            },
            { session }
        );
    }
    await Student.updateMany(
        { school: schoolId, enrolledClasses: classId },
        { $pull: { enrolledClasses: classId } },
        { session }
    );
    return students.length;
};

/** Permanently erases the class's academic records, all or nothing. */
export const deleteClassWithRecords = async ({ schoolId, classDoc }) => {
    const classId = classDoc._id;
    const ids = await loadAssignmentIds({ schoolId, classId });
    const byStandardWork = { school: schoolId, $or: [{ class: classId }, { assignment: { $in: ids.standard } }] };
    const byReading = { school: schoolId, assignment: { $in: ids.reading } };
    const byStandardAssignment = { school: schoolId, assignment: { $in: ids.standard } };
    const byClass = { school: schoolId, class: classId };

    const removals = [
        [PracticeIntegrityEvent, byStandardAssignment],
        [PracticeSession, byStandardAssignment],
        [StandardsGradebookEntry, byStandardWork],
        [ReviewTask, byStandardWork],
        [InterventionCase, byStandardWork],
        [StandardQuestionPool, byStandardWork],
        [HomeworkSubmission, { school: schoolId, homeworkAssignment: { $in: ids.homework } }],
        [ReadingCompletion, byReading],
        [ReadingFluencyAttempt, byReading],
        [ReadingFluencyProgress, byReading],
        [Grade, gradeScope({ schoolId, classId, ids })],
        [StandardAssignment, byClass],
        [Assignment, byClass],
        [HomeworkAssignment, byClass],
        [ReadingAssignment, byClass]
    ];

    const detachedStudents = await withTransaction(async (session) => {
        const detached = await detachStudents({ schoolId, classDoc, session });
        await Teacher.updateMany(
            { school: schoolId, 'assignedClasses.class': classId },
            { $pull: { assignedClasses: { class: classId } } },
            { session }
        );
        for (const [model, filter] of removals) {
            await model.deleteMany(filter, { session });
        }
        classDoc.isActive = false;
        classDoc.classTeacher = null;
        classDoc.subjects = [];
        await classDoc.save({ session });
        return detached;
    });

    return {
        detachedStudents,
        deletedAssignments: {
            standard: ids.standard.length,
            generic: ids.assignments.length,
            homework: ids.homework.length,
            reading: ids.reading.length
        }
    };
};
