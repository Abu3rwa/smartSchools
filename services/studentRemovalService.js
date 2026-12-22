import mongoose from 'mongoose';
import Student from '../models/Student.js';
import '../models/Grade.js';
import '../models/Attendance.js';
import '../models/HomeworkSubmission.js';
import '../models/PracticeAttempt.js';
import '../models/StandardsGradebookEntry.js';
import '../models/SBRReportCard.js';
import '../models/TraditionalReportCard.js';
import '../models/Invoice.js';
import '../models/Payment.js';
import '../models/StudentYearSummary.js';

const STUDENT_REF = 'Student';
// Settings and messages about a student, not records of them.
const NOT_RECORDS = new Set(['Notification', 'HomeworkHelperPreference', 'VocabStudentPrefs']);
const LOOKUPS_AT_ONCE = 6;

const refOf = (type) => type.options?.ref || type.caster?.options?.ref || type.embeddedSchemaType?.options?.ref;

const studentPaths = (schema, prefix = '') => {
    const paths = [];
    schema.eachPath((path, type) => {
        if (refOf(type) === STUDENT_REF) paths.push(`${prefix}${path}`);
        if (type.schema) paths.push(...studentPaths(type.schema, `${prefix}${path}.`));
    });
    return paths;
};

/** Every place in the database that points at a student. */
export const listStudentLinks = () => mongoose.modelNames()
    .filter((name) => name !== STUDENT_REF && !NOT_RECORDS.has(name))
    .flatMap((name) => {
        const model = mongoose.model(name);
        const hasSchool = Boolean(model.schema.path('school'));
        return studentPaths(model.schema).map((path) => ({ name, model, path, hasSchool }));
    });

/**
 * Which of these students still have records (marks, attendance, invoices and
 * so on). Those students can be deactivated but never permanently deleted.
 * Returns student id -> the kinds of record found.
 */
export const findStudentsWithRecords = async ({ schoolId, studentIds, links = listStudentLinks() }) => {
    const wanted = new Set(studentIds.map(String));
    const found = new Map();
    const queue = [...links];
    const worker = async () => {
        for (let link = queue.shift(); link; link = queue.shift()) {
            const filter = { [link.path]: { $in: studentIds } };
            if (link.hasSchool) filter.school = schoolId;
            const ids = await link.model.distinct(link.path, filter);
            for (const id of ids.map(String)) {
                if (!wanted.has(id)) continue;
                if (!found.has(id)) found.set(id, new Set());
                found.get(id).add(link.name);
            }
        }
    };
    await Promise.all(Array.from({ length: LOOKUPS_AT_ONCE }, worker));

    // A student who has been in a class has a history worth keeping.
    const enrolled = await Student.find({
        school: schoolId,
        _id: { $in: studentIds },
        'classEnrollmentHistory.0': { $exists: true }
    }).select('_id').lean();
    for (const { _id } of enrolled) {
        const id = String(_id);
        if (!found.has(id)) found.set(id, new Set());
        found.get(id).add('ClassHistory');
    }
    return found;
};
