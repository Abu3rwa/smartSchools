import { assertCondition } from '../curriculum/curriculumErrors.js';
import { assertClassSubjectStaffAccess } from './unitLookup.js';
import { listClassStudents } from '../classworkSelfCheckService.js';
import { resolveTeacherProfile, isTeacherAuthorizedForClassSubject } from '../../helpers/teacherScoping.js';
import Standard from '../../models/Standard.js';
import StandardEvidenceSetAside from '../../models/StandardEvidenceSetAside.js';

const toId = (value) => (value ? String(value) : '');

const staffName = (user = {}) => {
    const full = [user?.firstName, user?.lastName].filter(Boolean).join(' ').trim();
    return full || String(user?.name || user?.email || '');
};

const serialize = (doc = {}) => ({
    id: toId(doc._id),
    studentId: toId(doc.student),
    standardId: toId(doc.standard),
    sourceType: doc.sourceType,
    sourceId: toId(doc.sourceId),
    sourceTitle: String(doc.sourceTitle || ''),
    evidenceDate: doc.evidenceDate || null,
    percent: doc.percent ?? null,
    reason: String(doc.reason || ''),
    setAsideByName: String(doc.setAsideByName || ''),
    setAsideAt: doc.setAsideAt || null,
    restoredAt: doc.restoredAt || null
});

/**
 * A teacher takes one answer set out of a student's standard evidence, with a
 * written reason, and can undo it. The engine skips active set-asides; the
 * record keeps who/when/why for the teacher's own view.
 */
export const createStandardEvidenceSetAsideService = ({
    models = { Standard, StandardEvidenceSetAside },
    loadRoster = listClassStudents,
    assertAccess = assertClassSubjectStaffAccess,
    resolveTeacher = resolveTeacherProfile,
    canTeach = isTeacherAuthorizedForClassSubject,
    now = () => new Date()
} = {}) => {
    const authorize = (scope) => assertAccess({ ...scope, resolveTeacher, canTeach });

    const createSetAside = async ({
        req,
        classId,
        subjectId,
        academicYear,
        studentId,
        standardId,
        sourceType,
        sourceId,
        sourceTitle = '',
        evidenceDate = null,
        percent = null,
        reason
    }) => {
        await authorize({ req, classId, subjectId });
        assertCondition(academicYear, 400, 'An academic year is required', { code: 'SET_ASIDE_SCOPE_REQUIRED' });

        const roster = await loadRoster({ schoolId: req.schoolId, classId });
        const inClass = roster.some((student) => toId(student._id) === toId(studentId));
        assertCondition(inClass, 404, 'The student is not in this class', { code: 'STUDENT_NOT_IN_CLASS' });

        const standard = await models.Standard.findOne({
            _id: standardId,
            school: req.schoolId,
            subject: subjectId
        }).select('_id').lean();
        assertCondition(standard, 404, 'The standard was not found', { code: 'STANDARD_NOT_FOUND' });

        const existing = await models.StandardEvidenceSetAside.findOne({
            school: req.schoolId,
            class: classId,
            subject: subjectId,
            academicYear,
            student: studentId,
            standard: standardId,
            sourceType,
            sourceId,
            restored: false
        }).lean();
        assertCondition(!existing, 409, 'This answer set is already set aside', {
            code: 'SET_ASIDE_EXISTS'
        });

        const doc = await models.StandardEvidenceSetAside.create({
            school: req.schoolId,
            academicYear,
            class: classId,
            subject: subjectId,
            student: studentId,
            standard: standardId,
            sourceType,
            sourceId,
            sourceTitle: String(sourceTitle || '').trim(),
            evidenceDate: evidenceDate ? new Date(evidenceDate) : null,
            percent: percent === null || percent === undefined ? null : Number(percent),
            reason: String(reason || '').trim(),
            setAsideBy: req.user?._id || null,
            setAsideByName: staffName(req.user),
            setAsideAt: now(),
            restored: false
        });

        return serialize(doc);
    };

    const restoreSetAside = async ({ req, id }) => {
        const doc = await models.StandardEvidenceSetAside.findOne({ _id: id, school: req.schoolId });
        assertCondition(doc, 404, 'The set-aside answer set was not found', { code: 'SET_ASIDE_NOT_FOUND' });
        await authorize({ req, classId: toId(doc.class), subjectId: toId(doc.subject) });

        if (!doc.restored) {
            doc.restored = true;
            doc.restoredBy = req.user?._id || null;
            doc.restoredAt = now();
            await doc.save();
        }
        return serialize(doc);
    };

    return { createSetAside, restoreSetAside };
};

export const standardEvidenceSetAsideService = createStandardEvidenceSetAsideService();

export default standardEvidenceSetAsideService;
