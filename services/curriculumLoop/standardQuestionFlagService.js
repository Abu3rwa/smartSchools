import { assertCondition } from '../curriculum/curriculumErrors.js';
import { assertClassSubjectStaffAccess } from './unitLookup.js';
import { resolveTeacherProfile, isTeacherAuthorizedForClassSubject } from '../../helpers/teacherScoping.js';
import Standard from '../../models/Standard.js';
import StandardQuestionFlag from '../../models/StandardQuestionFlag.js';

const toId = (value) => (value ? String(value) : '');

const staffName = (user = {}) => {
    const full = [user?.firstName, user?.lastName].filter(Boolean).join(' ').trim();
    return full || String(user?.name || user?.email || '');
};

const serialize = (doc = {}) => ({
    id: toId(doc._id),
    standardId: toId(doc.standard),
    questionKey: String(doc.questionKey || ''),
    questionText: String(doc.questionText || ''),
    reason: String(doc.reason || ''),
    flaggedByName: String(doc.flaggedByName || ''),
    flaggedAt: doc.flaggedAt || null,
    restoredAt: doc.restoredAt || null
});

/**
 * A teacher flags one question as unclear or misleading so it leaves the
 * standard's mastery score, and can undo it. The engine skips active flags;
 * the record keeps who/when/why for the teacher's own view.
 */
export const createStandardQuestionFlagService = ({
    models = { Standard, StandardQuestionFlag },
    assertAccess = assertClassSubjectStaffAccess,
    resolveTeacher = resolveTeacherProfile,
    canTeach = isTeacherAuthorizedForClassSubject,
    now = () => new Date()
} = {}) => {
    const authorize = (scope) => assertAccess({ ...scope, resolveTeacher, canTeach });

    const createQuestionFlag = async ({
        req,
        classId,
        subjectId,
        academicYear,
        standardId,
        questionKey,
        questionText = '',
        reason = ''
    }) => {
        await authorize({ req, classId, subjectId });
        assertCondition(academicYear, 400, 'An academic year is required', {
            code: 'QUESTION_FLAG_SCOPE_REQUIRED'
        });
        const key = String(questionKey || '').trim();
        assertCondition(key, 400, 'A question is required', {
            code: 'QUESTION_FLAG_QUESTION_REQUIRED'
        });

        const standard = await models.Standard.findOne({
            _id: standardId,
            school: req.schoolId,
            subject: subjectId
        }).select('_id').lean();
        assertCondition(standard, 404, 'The standard was not found', { code: 'STANDARD_NOT_FOUND' });

        const existing = await models.StandardQuestionFlag.findOne({
            school: req.schoolId,
            class: classId,
            subject: subjectId,
            academicYear,
            standard: standardId,
            questionKey: key,
            restored: false
        }).lean();
        assertCondition(!existing, 409, 'This question is already flagged', {
            code: 'QUESTION_FLAG_EXISTS'
        });

        const doc = await models.StandardQuestionFlag.create({
            school: req.schoolId,
            academicYear,
            class: classId,
            subject: subjectId,
            standard: standardId,
            questionKey: key,
            questionText: String(questionText || '').trim(),
            reason: String(reason || '').trim(),
            flaggedBy: req.user?._id || null,
            flaggedByName: staffName(req.user),
            flaggedAt: now(),
            restored: false
        });

        return serialize(doc);
    };

    const restoreQuestionFlag = async ({ req, id }) => {
        const doc = await models.StandardQuestionFlag.findOne({ _id: id, school: req.schoolId });
        assertCondition(doc, 404, 'The flagged question was not found', { code: 'QUESTION_FLAG_NOT_FOUND' });
        await authorize({ req, classId: toId(doc.class), subjectId: toId(doc.subject) });

        if (!doc.restored) {
            doc.restored = true;
            doc.restoredBy = req.user?._id || null;
            doc.restoredAt = now();
            await doc.save();
        }
        return serialize(doc);
    };

    return { createQuestionFlag, restoreQuestionFlag };
};

export const standardQuestionFlagService = createStandardQuestionFlagService();

export default standardQuestionFlagService;
