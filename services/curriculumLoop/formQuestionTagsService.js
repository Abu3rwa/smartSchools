import { assertCondition } from '../curriculum/curriculumErrors.js';
import { assertClassSubjectStaffAccess } from './unitLookup.js';
import { resolveTeacherProfile, isTeacherAuthorizedForClassSubject } from '../../helpers/teacherScoping.js';
import Assignment from '../../models/Assignment.js';
import Class from '../../models/Class.js';
import Standard from '../../models/Standard.js';
import GoogleFormQuestionStandard from '../../models/GoogleFormQuestionStandard.js';

const MAX_TAG_ENTRIES = 200;

const toPointValue = (value) => {
    if (value === null || value === undefined || value === '') return null;
    const points = Number(value);
    return Number.isFinite(points) ? points : null;
};

const standardSummary = (standardDoc = {}) => ({
    standardId: String(standardDoc._id || ''),
    code: String(standardDoc.code || ''),
    name: String(standardDoc.name || ''),
    gradeLevel: Number.isFinite(Number(standardDoc.gradeLevel)) ? Number(standardDoc.gradeLevel) : null
});

export const createFormQuestionTagsService = ({
    models = { Assignment, Class, Standard, GoogleFormQuestionStandard },
    resolveTeacher = resolveTeacherProfile,
    canTeach = isTeacherAuthorizedForClassSubject
} = {}) => {
    const loadForm = async ({ req, classId, subjectId, academicYear, assignmentId }) => {
        const scope = {
            _id: assignmentId,
            school: req.schoolId,
            class: classId,
            subject: subjectId,
            assignmentTypeKey: 'google_form'
        };
        if (academicYear) scope.academicYear = String(academicYear);
        const assignment = await models.Assignment.findOne(scope)
            .select('_id title academicYear metadata.googleForm.questions')
            .lean();
        assertCondition(
            assignment,
            404,
            'The Google Form assessment was not found',
            { code: 'FORM_NOT_FOUND' }
        );
        return assignment;
    };

    const formQuestions = (assignment) => {
        const questions = Array.isArray(assignment.metadata?.googleForm?.questions)
            ? assignment.metadata.googleForm.questions
            : [];
        return questions.map((question) => ({
            questionId: String(question.questionId || ''),
            title: String(question.title || ''),
            type: String(question.type || ''),
            points: toPointValue(question.points)
        })).filter((question) => question.questionId);
    };

    const buildPayload = async ({ assignment, tagMap, schoolId }) => {
        const standardIds = [...new Set([...tagMap.values()].filter(Boolean))];
        const docs = standardIds.length
            ? await models.Standard.find({ _id: { $in: standardIds }, school: schoolId })
                .select('code name gradeLevel')
                .lean()
            : [];
        const byId = new Map(docs.map((doc) => [String(doc._id), doc]));

        return {
            assignmentId: String(assignment._id),
            title: String(assignment.title || ''),
            questions: formQuestions(assignment).map((question) => ({
                ...question,
                standardId: tagMap.get(question.questionId) || null
            })),
            standards: standardIds
                .filter((standardId) => byId.has(standardId))
                .map((standardId) => standardSummary(byId.get(standardId)))
        };
    };

    const getTags = async ({ req, classId, subjectId, academicYear, assignmentId }) => {
        await assertClassSubjectStaffAccess({ req, classId, subjectId, resolveTeacher, canTeach });
        const assignment = await loadForm({ req, classId, subjectId, academicYear, assignmentId });

        const stored = await models.GoogleFormQuestionStandard
            .find({ school: req.schoolId, assignment: assignment._id })
            .select('questionId standard')
            .lean();
        const tagMap = new Map(stored.map((row) => [String(row.questionId), String(row.standard)]));

        return buildPayload({ assignment, tagMap, schoolId: req.schoolId });
    };

    const setTags = async ({ req, classId, subjectId, academicYear, assignmentId, tags }) => {
        await assertClassSubjectStaffAccess({ req, classId, subjectId, resolveTeacher, canTeach });
        const assignment = await loadForm({ req, classId, subjectId, academicYear, assignmentId });

        assertCondition(
            Array.isArray(tags) && tags.length <= MAX_TAG_ENTRIES,
            400,
            `Send at most ${MAX_TAG_ENTRIES} question tags`,
            { code: 'FORM_TAG_ENTRIES_INVALID' }
        );

        const questionIds = new Set(formQuestions(assignment).map((question) => question.questionId));
        const tagMap = new Map();
        for (const tag of tags) {
            const questionId = String(tag?.questionId || '').trim();
            assertCondition(questionIds.has(questionId), 400, 'A tagged question is not part of this form', {
                code: 'FORM_TAG_QUESTION_UNKNOWN',
                details: { questionId }
            });
            const standardId = tag?.standardId ? String(tag.standardId).trim() : '';
            tagMap.set(questionId, standardId || null);
        }

        const standardIds = [...new Set([...tagMap.values()].filter(Boolean))];
        const docs = standardIds.length
            ? await models.Standard.find({ _id: { $in: standardIds }, school: req.schoolId })
                .select('code name gradeLevel subject isActive')
                .lean()
            : [];
        const byId = new Map(docs.map((doc) => [String(doc._id), doc]));

        const missing = standardIds.filter((standardId) => !byId.has(standardId));
        assertCondition(missing.length === 0, 400, 'Some standards were not found in this school', {
            code: 'TAG_STANDARD_NOT_FOUND',
            details: missing
        });
        const wrongSubject = docs.filter((doc) => String(doc.subject) !== String(subjectId));
        assertCondition(wrongSubject.length === 0, 400, 'A tagged standard belongs to another subject', {
            code: 'TAG_STANDARD_SUBJECT_MISMATCH',
            details: wrongSubject.map((doc) => String(doc._id))
        });
        const archived = docs.filter((doc) => doc.isActive === false);
        assertCondition(archived.length === 0, 400, 'A tagged standard is archived', {
            code: 'TAG_STANDARD_INACTIVE',
            details: archived.map((doc) => String(doc._id))
        });

        const existing = await models.GoogleFormQuestionStandard
            .find({ school: req.schoolId, assignment: assignment._id })
            .select('_id questionId standard')
            .lean();
        const stale = existing.filter((row) => (
            tagMap.get(String(row.questionId)) !== String(row.standard)
        ));
        if (stale.length) {
            await models.GoogleFormQuestionStandard.deleteMany({
                _id: { $in: stale.map((row) => row._id) },
                school: req.schoolId
            });
        }

        const userId = req.user?._id || null;
        const upserts = [...tagMap.entries()].filter(([, standardId]) => standardId);
        for (const [questionId, standardId] of upserts) {
            await models.GoogleFormQuestionStandard.findOneAndUpdate(
                { school: req.schoolId, assignment: assignment._id, questionId },
                { $set: { standard: standardId, taggedBy: userId } },
                { upsert: true }
            );
        }

        const payload = await buildPayload({ assignment, tagMap, schoolId: req.schoolId });

        const classDoc = classId
            ? await models.Class.findOne({ _id: classId, school: req.schoolId }).select('grade').lean()
            : null;
        const classGrade = Number(classDoc?.grade);
        const outsideGrade = Number.isFinite(classGrade)
            ? docs
                .filter((doc) => Number.isFinite(Number(doc.gradeLevel)) && Number(doc.gradeLevel) !== classGrade)
                .map((doc) => String(doc._id))
            : [];

        return {
            ...payload,
            warnings: outsideGrade.length
                ? [{ code: 'STANDARD_OUTSIDE_GRADE', standardIds: outsideGrade }]
                : []
        };
    };

    return { getTags, setTags };
};

export const formQuestionTagsService = createFormQuestionTagsService();
