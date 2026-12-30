import { assertCondition } from '../curriculum/curriculumErrors.js';
import { assertClassSubjectStaffAccess } from './unitLookup.js';
import { resolveTeacherProfile, isTeacherAuthorizedForClassSubject } from '../../helpers/teacherScoping.js';
import { deriveAssessmentKind, ASSESSMENT_KIND } from '../../utils/assessmentKind.js';
import { applyAttemptOverride, attemptOverrideVerdict } from '../assessment/attemptOverride.js';
import { refreshAssessmentGradebookTotals } from '../assessment/gradebookTotals.js';
import Standard from '../../models/Standard.js';
import StandardAssignment from '../../models/StandardAssignment.js';
import StandardQuestionPool from '../../models/StandardQuestionPool.js';
import PracticeAttempt from '../../models/PracticeAttempt.js';
import { supportSettleService } from './supportSettleService.js';
import logger from '../../utils/logger.js';

const EVIDENCE_STATUSES = ['answered', 'pending_review'];
const OBJECT_ID = /^[0-9a-f]{24}$/i;

const toId = (value) => (value ? String(value) : '');
const text = (value) => String(value || '').trim();
const normalizedAnswer = (value) => String(value ?? '').trim().slice(0, 200);

const textCandidatesFor = (questionKey, questionText) => {
    const candidates = new Set();
    if (questionKey.startsWith('text:')) candidates.add(text(questionKey.slice(5)));
    else if (!OBJECT_ID.test(questionKey)) candidates.add(text(questionKey));
    if (questionText) candidates.add(text(questionText));
    candidates.delete('');
    return [...candidates];
};

/**
 * The teacher accepts one answer from an item breakdown as correct. Every
 * attempt in this class-subject-year that gave that answer on that question,
 * for this standard, is marked correct through the existing teacherOverride
 * field, then the affected gradebook rows and mastery records are recounted so
 * Met / Not yet updates without a second grading path.
 */
export const createAcceptStandardAnswerService = ({
    models = { Standard, StandardAssignment, StandardQuestionPool, PracticeAttempt },
    assertAccess = assertClassSubjectStaffAccess,
    resolveTeacher = resolveTeacherProfile,
    canTeach = isTeacherAuthorizedForClassSubject,
    refreshTotals = refreshAssessmentGradebookTotals,
    recalcMastery = (studentId, standardId, schoolId) => models.PracticeAttempt.calculateMastery(
        studentId,
        standardId,
        80,
        5,
        3,
        schoolId
    ),
    settle = (payload) => supportSettleService.settleAfterQuiz(payload),
    now = () => new Date()
} = {}) => {
    const acceptAnswer = async ({
        req,
        classId,
        subjectId,
        academicYear,
        standardId,
        questionKey,
        questionText = '',
        answer,
        reason = ''
    }) => {
        await assertAccess({ req, classId, subjectId, resolveTeacher, canTeach });
        assertCondition(academicYear, 400, 'An academic year is required', {
            code: 'ANSWER_OVERRIDE_SCOPE_REQUIRED'
        });
        const key = text(questionKey);
        const acceptedAnswer = normalizedAnswer(answer);
        assertCondition(key, 400, 'A question is required', { code: 'ANSWER_OVERRIDE_QUESTION_REQUIRED' });
        assertCondition(acceptedAnswer, 400, 'An answer is required', { code: 'ANSWER_OVERRIDE_ANSWER_REQUIRED' });

        const standard = await models.Standard.findOne({
            _id: standardId,
            school: req.schoolId,
            subject: subjectId
        }).select('_id').lean();
        assertCondition(standard, 404, 'The standard was not found', { code: 'STANDARD_NOT_FOUND' });

        const assignments = await models.StandardAssignment.find({
            school: req.schoolId,
            class: classId,
            subject: subjectId,
            academicYear
        })
            .select('_id standard class subject teacher academicYear semester assessmentConfig gradebookCategory title instructions dueDate practiceConfig generalTest')
            .lean();
        if (assignments.length === 0) {
            return { standardId: toId(standardId), questionKey: key, answer: acceptedAnswer, updated: 0, studentIds: [] };
        }

        const assignmentById = new Map(assignments.map((assignment) => [toId(assignment._id), assignment]));
        const assignmentIds = [...assignmentById.keys()];

        const standardRefs = [...new Set(assignments.map((assignment) => toId(assignment.standard)).filter(Boolean))];
        const standardDocs = standardRefs.length
            ? await models.Standard.find({ _id: { $in: standardRefs }, school: req.schoolId })
                .select('_id category')
                .lean()
            : [];
        const standardById = new Map(standardDocs.map((doc) => [toId(doc._id), doc]));

        const pools = await models.StandardQuestionPool.find({
            school: req.schoolId,
            assignment: { $in: assignmentIds }
        })
            .select('assignment questions._id questions.standard questions.questionText')
            .lean();
        const poolStandardByQuestionId = new Map();
        const poolStandardByQuestionText = new Map();
        for (const pool of pools) {
            const assignmentId = toId(pool.assignment);
            for (const question of (Array.isArray(pool.questions) ? pool.questions : [])) {
                const standardRef = toId(question?.standard);
                if (!standardRef) continue;
                const questionId = toId(question?._id);
                if (questionId) poolStandardByQuestionId.set(`${assignmentId}:${questionId}`, standardRef);
                const questionTextKey = text(question?.questionText);
                if (questionTextKey && !poolStandardByQuestionText.has(`${assignmentId}:${questionTextKey}`)) {
                    poolStandardByQuestionText.set(`${assignmentId}:${questionTextKey}`, standardRef);
                }
            }
        }

        const or = [];
        if (OBJECT_ID.test(key)) or.push({ questionId: key });
        const textCandidates = textCandidatesFor(key, questionText);
        if (textCandidates.length) or.push({ questionText: { $in: textCandidates } });

        const attempts = await models.PracticeAttempt.find({
            school: req.schoolId,
            assignment: { $in: assignmentIds },
            status: { $in: EVIDENCE_STATUSES },
            $or: or
        })
            .select('assignment student standard questionId questionText studentAnswer isCorrect status gradingMode score teacherOverride rubricReview feedback');

        const targetStandardId = toId(standardId);
        const at = now();
        const touchedPairs = new Map();
        const studentIds = new Set();
        let updated = 0;

        for (const attempt of attempts) {
            const assignmentId = toId(attempt.assignment);
            const assignment = assignmentById.get(assignmentId);
            if (!assignment) continue;

            const kind = deriveAssessmentKind(assignment, standardById.get(toId(assignment.standard)));
            const attemptQuestionId = toId(attempt.questionId);
            const attemptQuestionText = text(attempt.questionText);
            const resolvedStandardId = kind === ASSESSMENT_KIND.GENERAL_TEST
                ? (
                    (attemptQuestionId && poolStandardByQuestionId.get(`${assignmentId}:${attemptQuestionId}`))
                    || poolStandardByQuestionText.get(`${assignmentId}:${attemptQuestionText}`)
                    || ''
                )
                : (toId(attempt.standard) || toId(assignment.standard));
            if (resolvedStandardId !== targetStandardId) continue;

            if (normalizedAnswer(attempt.studentAnswer) !== acceptedAnswer) continue;
            if (attemptOverrideVerdict(attempt) === true) continue;

            applyAttemptOverride(attempt, {
                isCorrect: true,
                reason,
                userId: req.user?._id || null,
                at
            });
            await attempt.save();

            updated += 1;
            const studentId = toId(attempt.student);
            if (studentId) {
                studentIds.add(studentId);
                touchedPairs.set(`${assignmentId}:${studentId}`, { assignmentId, studentId });
            }
        }

        for (const { assignmentId, studentId } of touchedPairs.values()) {
            const assignment = assignmentById.get(assignmentId);
            try {
                await refreshTotals({ schoolId: req.schoolId, assignment, studentId });
            } catch (err) {
                logger.error('gradebook_refresh_after_answer_accept_failed', {
                    assignmentId,
                    studentId,
                    error: err?.message || String(err)
                });
            }
        }

        for (const assignmentId of new Set([...touchedPairs.values()].map((pair) => pair.assignmentId))) {
            await settle({ schoolId: req.schoolId, school: req.school, assignmentId, actorId: req.user?._id });
        }

        for (const studentId of studentIds) {
            try {
                await recalcMastery(studentId, standardId, req.schoolId);
            } catch (err) {
                logger.error('mastery_recalc_after_answer_accept_failed', {
                    studentId,
                    standardId: toId(standardId),
                    error: err?.message || String(err)
                });
            }
        }

        return {
            standardId: targetStandardId,
            questionKey: key,
            answer: acceptedAnswer,
            updated,
            studentIds: [...studentIds]
        };
    };

    return { acceptAnswer };
};

export const acceptStandardAnswerService = createAcceptStandardAnswerService();

export default acceptStandardAnswerService;
