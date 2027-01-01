import PlpStudentRecord from '../../models/PlpStudentRecord.js';
import School from '../../models/School.js';
import Student from '../../models/Student.js';
import User from '../../models/User.js';
import { withPrintPageCss } from '../../utils/printableHtml.js';
import { writePlpAudit } from '../plpAuditService.js';
import { matchStudentsInText } from '../plpObservationCaptureService.js';
import { buildStaffReportHtml, STAFF_PAGE_MARGIN } from '../plpReportTemplate.js';
import { classStudents, fullName } from '../studentGrowth/noteService.js';
import { growthError, openRecordFilter, requireClass } from '../studentGrowth/scopeService.js';
import { buildFamilyModel, LIMITS, loadFamilyData, loadFamilyNotes, MAX_SHOWN_NOTES, wholeSentences } from './familyModel.js';
import { buildFamilyHtml, FAMILY_PAGE_MARGIN } from './familyTemplate.js';
import { loadPeriod } from './period.js';
import { buildStaffStudent, loadStaffData } from './staffData.js';

// The Personal Learning Plan as a page to print: a Family version and a Staff
// version, for one student or a whole class. The browser saves the PDF.

const toId = (value) => (value ? String(value._id || value) : '');

/** Homeroom teachers, their supervisors and admins. A subject teacher sees only part of a plan, so never prints one. */
const requireWholeClass = async (req, classId) => {
    const { scope, classroom } = await requireClass(req, classId);
    if (classroom.level !== 'full') {
        throw growthError(403, 'Only the homeroom teacher, a supervisor or an admin can make this PDF.', 'PDF_NOT_YOURS');
    }
    return { scope, classroom };
};

const requireStudent = async (req, studentId) => {
    const student = await Student.findOne({ _id: studentId, school: req.schoolId }).select('firstName lastName studentId currentClass').lean();
    if (!student) throw growthError(404, 'Student not found.', 'STUDENT_NOT_FOUND');
    return { student, ...await requireWholeClass(req, toId(student.currentClass)) };
};

// Each version reads only the fields it prints. Scores stay out of the family's.
const RECORD_FIELDS = 'student teacher class cycle month academicYear status createdAt familyWords.message familyWords.homeHelp';
const STAFF_FIELDS = `${RECORD_FIELDS} theme level awardDecision awardDecisionReason traitScoreEntries scores`;

/** The class was checked already, so it takes the place of the filter's list of classes. */
const loadRecords = async ({ req, scope, classroom, studentIds, fields = RECORD_FIELDS }) => PlpStudentRecord.find({
    ...await openRecordFilter(req), academicYear: scope.academicYear, class: classroom.id, student: { $in: studentIds }
}).select(fields).populate('cycle', 'title').sort({ createdAt: -1 }).lean();

const periodFor = ({ req, scope, records, key, recordId, now }) => loadPeriod({
    key, records, recordId, schoolId: req.schoolId, academicYear: scope.academicYear, now
});

const loadPeople = async (req, records) => {
    const ids = [...new Set(records.map((row) => toId(row.teacher)).filter(Boolean))];
    const [school, teachers] = await Promise.all([
        School.findOne({ _id: req.schoolId }).select('name').lean(),
        ids.length ? User.find({ _id: { $in: ids }, school: req.schoolId }).select('firstName lastName').lean() : []
    ]);
    return { school, teacherNames: new Map(teachers.map((row) => [toId(row), row])) };
};

const newestOf = (records, studentId) => records.find((row) => toId(row.student) === toId(studentId)) || null;

const makeHtml = async ({ req, scope, classroom, students, kind, language, key, recordId = '', own = {}, now, deps = {} }) => {
    const studentIds = students.map(toId);
    const records = await loadRecords({ req, scope, classroom, studentIds, fields: kind === 'staff' ? STAFF_FIELDS : RECORD_FIELDS });
    const period = { ...await periodFor({ req, scope, records, key, recordId, now }), academicYear: scope.academicYear };
    const { school, teacherNames } = await loadPeople(req, records);

    if (kind === 'staff') {
        const data = await loadStaffData({ req, scope, classroom, studentIds, period, ...(deps.loadEvents ? { loadEvents: deps.loadEvents } : {}) });
        const parts = students.map((student) => buildStaffStudent({ student, classroom, school, teacherNames, period, data, language, now }));
        return { html: withPrintPageCss(buildStaffReportHtml(parts, { language }), { margin: STAFF_PAGE_MARGIN }), period, notShown: 0 };
    }

    const data = await loadFamilyData({
        schoolId: req.schoolId, school: req.school, classId: classroom.id, academicYear: scope.academicYear, studentIds, period, now,
        ...(deps.statuses ? { statuses: deps.statuses } : {})
    });
    const models = students.map((student) => {
        const record = newestOf(period.records, student);
        return buildFamilyModel({
            student,
            classroom,
            schoolName: school?.name || '',
            teacherName: fullName(teacherNames.get(toId((record || newestOf(records, student))?.teacher))),
            period,
            data,
            words: { ...record?.familyWords, ...own.words },
            noteIds: own.noteIds || null,
            language,
            now
        });
    });
    return {
        html: withPrintPageCss(buildFamilyHtml(models, { language }), { margin: FAMILY_PAGE_MARGIN }),
        period,
        notShown: models.reduce((sum, model) => sum + model.notShown, 0)
    };
};

/** What the teacher chooses from before the PDF: the notes the family may read, and the two texts. */
export const getPdfChoices = async ({ req, studentId, period: key = 'round', recordId = '', now = new Date() }) => {
    const { student, scope, classroom } = await requireStudent(req, studentId);
    const [records, classmates] = await Promise.all([
        loadRecords({ req, scope, classroom, studentIds: [toId(student)] }),
        classStudents(req, classroom.id)
    ]);
    const period = await periodFor({ req, scope, records, key, recordId, now });
    const notes = await loadFamilyNotes({ schoolId: req.schoolId, records: period.records, period });
    const others = classmates.filter((row) => toId(row) !== toId(student))
        .map((row) => ({ _id: toId(row), firstName: row.firstName, lastName: row.lastName }));
    const record = newestOf(period.records, student);
    return {
        canSave: scope.canWritePlp && Boolean(record) && record.status !== 'locked',
        record: record && { id: toId(record), status: record.status, round: record.cycle?.title || '' },
        message: record?.familyWords?.message || '',
        homeHelp: record?.familyWords?.homeHelp || '',
        maxNotes: MAX_SHOWN_NOTES,
        notes: notes.map((row) => ({
            id: toId(row),
            text: row.note,
            at: row.createdAt,
            isTooLong: !wholeSentences(row.note, LIMITS.note),
            names: matchStudentsInText(row.note, others).matches.map((match) => match.name)
        }))
    };
};

export const makeStudentPdf = async ({ req, studentId, payload, now = new Date(), deps }) => {
    const { student, scope, classroom } = await requireStudent(req, studentId);
    const { kind, language, period, recordId, noteIds, message, homeHelp } = payload;
    const words = Object.fromEntries(Object.entries({ message, homeHelp }).filter(([, value]) => value !== undefined));
    const { html, notShown } = await makeHtml({
        req, scope, classroom, students: [student], kind, language, key: period, recordId, own: { words, noteIds }, now, deps
    });
    return { html, notShown };
};

/** One file with every student of the class, each on new pages. */
export const makeClassPdf = async ({ req, payload, now = new Date(), deps }) => {
    const { scope, classroom } = await requireWholeClass(req, payload.classId);
    const students = await classStudents(req, classroom.id);
    if (!students.length) throw growthError(404, 'This class has no students yet.', 'CLASS_EMPTY');
    const { html, period } = await makeHtml({
        req, scope, classroom, students, kind: payload.kind, language: payload.language, key: payload.period, now, deps
    });
    const withoutComment = students.filter((row) => !newestOf(period.records, row)?.familyWords?.message);
    return { html, students: students.length, withoutComment: withoutComment.map(fullName) };
};

/** Saves the two texts for the family on the student's record. They are never staff notes. */
export const saveFamilyWords = async ({ req, studentId, payload }) => {
    const { scope, student, classroom } = await requireStudent(req, studentId);
    if (!scope.canWritePlp) throw growthError(403, 'You can read this plan, but not change it.', 'READ_ONLY');
    const record = await PlpStudentRecord.findOne({
        ...await openRecordFilter(req), _id: payload.recordId, student: toId(student), class: classroom.id, academicYear: scope.academicYear
    }).select('status').lean();
    if (!record) throw growthError(404, 'This Personal Learning Plan was not found.', 'RECORD_NOT_FOUND');
    if (record.status === 'locked') throw growthError(409, 'This Personal Learning Plan is closed.', 'RECORD_LOCKED');
    const words = { message: payload.message, homeHelp: payload.homeHelp };
    await PlpStudentRecord.updateOne(
        { _id: record._id, school: req.schoolId },
        { $set: { familyWords: { ...words, updatedBy: req.user._id, updatedAt: new Date() } } }
    );
    await writePlpAudit({
        school: req.schoolId, actor: req.user._id, action: 'family_words_saved', targetType: 'PlpStudentRecord', targetId: record._id, meta: {}
    });
    return words;
};
