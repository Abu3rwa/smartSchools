import { assertCondition } from '../curriculum/curriculumErrors.js';
import { assertClassSubjectStaffAccess } from './unitLookup.js';
import { resolveTeacherProfile, isTeacherAuthorizedForClassSubject } from '../../helpers/teacherScoping.js';
import { getEffectiveAssessmentPolicy } from '../academicExcellenceSettingsService.js';
import { DEFAULT_SUPPORT_PACK_PREFERENCES } from '../../utils/academicExcellenceSettings.js';
import {
    createStandardAssignmentWithPool,
    buildQuestionPool,
    buildDefaultAssignmentTitle,
    sanitizeImportedQuestions
} from '../standardAssignmentService.js';
import { balanceTrueFalse, findQuestionProblem, questionKey as normalizeText } from '../../utils/questionQuality.js';
import { loadSkillpathQuestions, wasSeenInSkillpath } from '../skillpath/seenQuestions.js';
import { findStudentsAtLimit } from './recheckUsage.js';
import ReteachCycle from '../../models/ReteachCycle.js';
import StandardAssignment from '../../models/StandardAssignment.js';
import StandardQuestionPool from '../../models/StandardQuestionPool.js';
import PracticeAttempt from '../../models/PracticeAttempt.js';
import Student from '../../models/Student.js';
import Class from '../../models/Class.js';
import Subject from '../../models/Subject.js';
import Standard from '../../models/Standard.js';
import Teacher from '../../models/Teacher.js';

const toId = (value) => (value ? String(value) : '');

export const SUPPORT_PACK_DEFAULTS = DEFAULT_SUPPORT_PACK_PREFERENCES;

export const MAX_SUPPORT_PACK_COUNT = 20;

const lastAction = (cycle, type) => (Array.isArray(cycle?.actions) ? cycle.actions : [])
    .filter((action) => action.type === type)
    .slice(-1)[0] || null;

const studentName = (student) => `${String(student?.firstName || '')} ${String(student?.lastName || '')}`.trim();

const draftQuestionView = (question = {}, index, aiStart) => ({
    index,
    questionText: String(question?.questionText || ''),
    questionType: String(question?.questionType || ''),
    options: (Array.isArray(question?.options) ? question.options : []).map((option) => ({
        label: String(option?.label || ''),
        text: String(option?.text || '')
    })),
    correctAnswer: String(question?.correctAnswer ?? ''),
    explanation: String(question?.explanation || ''),
    draftedByAi: index >= aiStart
});

const aiStartOf = (value, length) => {
    const number = Number(value);
    return Number.isInteger(number) && number >= 0 ? number : length;
};

/** What the teacher reviews: every drafted question, marked when the AI wrote it. */
export const serializeDraft = (draft) => {
    if (!draft || !Array.isArray(draft.practice) || !Array.isArray(draft.recheck)) return null;
    const practiceAiStart = aiStartOf(draft.practiceAiStart, draft.practice.length);
    const recheckAiStart = aiStartOf(draft.recheckAiStart, draft.recheck.length);
    return {
        studentIds: (Array.isArray(draft.studentIds) ? draft.studentIds : []).map(toId).filter(Boolean),
        sessionType: draft.sessionType === 'homework' ? 'homework' : 'classwork',
        practice: draft.practice.map((question, index) => draftQuestionView(question, index, practiceAiStart)),
        recheck: draft.recheck.map((question, index) => draftQuestionView(question, index, recheckAiStart)),
        createdAt: draft.createdAt || null
    };
};

const keptIndexes = (value, length) => {
    if (!Array.isArray(value)) return Array.from({ length }, (_, index) => index);
    const kept = new Set();
    for (const entry of value) {
        const index = Number(entry);
        if (Number.isInteger(index) && index >= 0 && index < length) kept.add(index);
    }
    return Array.from(kept).sort((a, b) => a - b);
};

/**
 * The questions the teacher kept from a draft. Leaving out a list keeps all
 * of it; at least one practice and one re-check question must stay. A kept
 * AI-written re-check question still goes through the pool approval it always
 * needed.
 */
export const pickReviewedDraft = (draft, body = {}) => {
    assertCondition(
        draft && Array.isArray(draft.practice) && Array.isArray(draft.recheck),
        409,
        'There is no support draft to send',
        { code: 'SUPPORT_DRAFT_MISSING' }
    );
    const practiceIndexes = keptIndexes(body.keepPractice, draft.practice.length);
    const recheckIndexes = keptIndexes(body.keepRecheck, draft.recheck.length);
    assertCondition(practiceIndexes.length > 0 && recheckIndexes.length > 0, 400, 'Keep at least one practice and one re-check question', {
        code: 'SUPPORT_DRAFT_EMPTY'
    });
    const recheckAiStart = aiStartOf(draft.recheckAiStart, draft.recheck.length);
    return {
        practice: practiceIndexes.map((index) => draft.practice[index]),
        recheck: recheckIndexes.map((index) => draft.recheck[index]),
        recheckDraftedByAi: recheckIndexes.some((index) => index >= recheckAiStart),
        sessionType: draft.sessionType === 'homework' ? 'homework' : 'classwork'
    };
};

/**
 * A support pack books two fixed items in one step: a practice (classwork or
 * homework, teaching status only) and a re-check that stays closed until the
 * practice is finished. Questions are reused from already-published pools
 * first, never the ones these students answered wrong, and AI only fills the
 * gap at teacher time. No student data reaches the AI.
 */
export const createSupportPackService = ({
    models = {
        ReteachCycle,
        StandardAssignment,
        StandardQuestionPool,
        PracticeAttempt,
        Student,
        Class,
        Subject,
        Standard,
        Teacher
    },
    createAssignment = createStandardAssignmentWithPool,
    generatePool = buildQuestionPool,
    buildTitle = buildDefaultAssignmentTitle,
    sanitizeQuestions = sanitizeImportedQuestions,
    assertAccess = assertClassSubjectStaffAccess,
    resolveTeacher = resolveTeacherProfile,
    canTeach = isTeacherAuthorizedForClassSubject,
    policyLoader = getEffectiveAssessmentPolicy,
    loadSeenQuestions = loadSkillpathQuestions,
    now = () => new Date()
} = {}) => {
    const authorize = (scope) => assertAccess({ ...scope, resolveTeacher, canTeach });

    // A re-check proves nothing with a question the student has already met in
    // SkillPath. The practice takes those first, so new ones stay for the check.
    const loadSeenInSkillpath = ({ req, studentIds }) => loadSeenQuestions({ schoolId: req.schoolId, studentIds });
    const splitReady = ({ reusable, seen, practiceCount, recheckCount }) => {
        const isSeen = (question) => wasSeenInSkillpath(seen, question.questionText);
        const fresh = reusable.filter((question) => !isSeen(question));
        const practice = [...reusable.filter(isSeen), ...fresh].slice(0, practiceCount);
        const taken = new Set(practice);
        return { practice, recheck: fresh.filter((question) => !taken.has(question)).slice(0, recheckCount) };
    };

    const loadCycle = async ({ req, id }) => {
        const cycle = await models.ReteachCycle.findOne({ _id: id, school: req.schoolId }).lean();
        assertCondition(cycle, 404, 'Reteach cycle not found', { code: 'RETEACH_CYCLE_NOT_FOUND' });
        await authorize({ req, classId: toId(cycle.class), subjectId: toId(cycle.subject) });
        return cycle;
    };

    /** The students who already had every report quiz the school allows on this skill. */
    const listStudentsAtLimit = async ({ req, cycle, studentIds = cycle.students || [] }) => findStudentsAtLimit({
        policy: await policyLoader(req.schoolId),
        studentIds,
        schoolId: req.schoolId,
        classId: toId(cycle.class),
        subjectId: toId(cycle.subject),
        academicYear: String(cycle.academicYear || ''),
        standardId: toId(cycle.standard),
        models
    });

    // One student at the limit never blocks the others.
    const isCapReached = async ({ req, cycle, studentIds = cycle.students || [] }) => (
        studentIds.length > 0
        && (await listStudentsAtLimit({ req, cycle, studentIds })).length === studentIds.length
    );

    // The authored wrong answers these students gave on this standard — their
    // text must never appear in either pack item.
    const loadMissedTexts = async ({ req, cycle, studentIds }) => {
        const attempts = await models.PracticeAttempt.find({
            school: req.schoolId,
            student: { $in: studentIds },
            standard: cycle.standard,
            status: { $in: ['answered', 'pending_review'] }
        }).select('questionText isCorrect teacherOverride').lean();
        const missed = new Set();
        for (const attempt of attempts) {
            const effective = attempt.teacherOverride?.isCorrect != null
                ? attempt.teacherOverride.isCorrect
                : attempt.isCorrect;
            if (effective === false) missed.add(normalizeText(attempt.questionText));
        }
        return missed;
    };

    // Only questions worth asking: stored filler is skipped, never deleted.
    const loadReusableQuestions = async ({ req, cycle, missedTexts, standardCode = '' }) => {
        const pools = await models.StandardQuestionPool.find({
            school: req.schoolId,
            standard: cycle.standard,
            status: 'published',
            isActive: true
        }).select('questions').lean();

        const seen = new Set();
        const questions = [];
        for (const pool of pools) {
            for (const raw of Array.isArray(pool.questions) ? pool.questions : []) {
                const key = normalizeText(raw?.questionText);
                if (!key || seen.has(key) || missedTexts.has(key)) continue;
                if (findQuestionProblem(raw, { standardCode })) continue;
                const { questions: sanitized, error } = sanitizeQuestions([raw]);
                if (error || sanitized.length !== 1) continue;
                seen.add(key);
                questions.push({ ...sanitized[0], questionText: raw.questionText });
            }
        }
        return balanceTrueFalse(questions);
    };

    const resolveStudents = async ({ req, cycle }) => {
        const ids = (Array.isArray(cycle.students) ? cycle.students : []).map(toId).filter(Boolean);
        if (ids.length === 0) return [];
        const students = await models.Student.find({
            _id: { $in: ids },
            school: req.schoolId
        }).select('firstName lastName').lean();
        const byId = new Map(students.map((student) => [toId(student._id), student]));
        return ids
            .map((id) => byId.get(id))
            .filter(Boolean)
            .map((student) => ({ id: toId(student._id), name: studentName(student) }));
    };

    const loadStandardContext = async ({ req, cycle }) => {
        const [standard, classDoc, subject] = await Promise.all([
            models.Standard.findOne({ _id: cycle.standard, school: req.schoolId }).lean(),
            models.Class.findById(cycle.class).select('name grade section subjects').lean(),
            models.Subject.findById(cycle.subject).select('name').lean()
        ]);
        assertCondition(standard, 404, 'The standard was not found', { code: 'STANDARD_NOT_FOUND' });
        assertCondition(classDoc, 404, 'The class was not found', { code: 'CLASS_NOT_FOUND' });
        return { standard, classDoc, subjectName: subject?.name || 'General Studies' };
    };

    // A pack belongs to the teacher who clicked it; an admin acting for the
    // class falls back to the cycle's author, then the class's subject teacher.
    const resolvePackTeacher = async ({ req, cycle, classDoc }) => {
        const own = await resolveTeacher(req);
        if (own?._id) return toId(own._id);
        if (cycle.createdBy) {
            const author = await models.Teacher.findOne({ user: cycle.createdBy }).select('_id').lean();
            if (author?._id) return toId(author._id);
        }
        const fromClass = (Array.isArray(classDoc?.subjects) ? classDoc.subjects : [])
            .find((entry) => toId(entry.subject) === toId(cycle.subject) && entry.teacher);
        assertCondition(fromClass?.teacher, 400, 'No teacher is assigned to this class and subject', {
            code: 'SUPPORT_PACK_TEACHER_MISSING'
        });
        return toId(fromClass.teacher);
    };

    const getPreview = async ({ req, id }) => {
        const cycle = await loadCycle({ req, id });
        const [students, context, capReached, existingRecheck] = await Promise.all([
            resolveStudents({ req, cycle }),
            loadStandardContext({ req, cycle }),
            isCapReached({ req, cycle }),
            Promise.resolve(lastAction(cycle, 'recheck'))
        ]);
        const missedTexts = await loadMissedTexts({
            req,
            cycle,
            studentIds: (Array.isArray(cycle.students) ? cycle.students : []).map(toId)
        });
        const [reusable, seen] = await Promise.all([
            loadReusableQuestions({ req, cycle, missedTexts, standardCode: context.standard.code }),
            loadSeenInSkillpath({ req, studentIds: cycle.students })
        ]);
        const reuse = splitReady({ reusable, seen, ...SUPPORT_PACK_DEFAULTS });

        return {
            cycleId: toId(cycle._id),
            standard: {
                id: toId(context.standard._id),
                code: context.standard.code || '',
                name: context.standard.name || ''
            },
            students,
            defaults: { ...SUPPORT_PACK_DEFAULTS },
            reuse: {
                ...reuse,
                available: reusable.length
            },
            missedQuestionCount: missedTexts.size,
            capReached,
            alreadySent: Boolean(existingRecheck),
            practiceSent: Boolean(lastAction(cycle, 'practice')),
            draft: serializeDraft(cycle.draftPack)
        };
    };

    const generateMissing = async ({ standard, subjectName, count, excludeTexts, practiceConfig }) => {
        const { questions } = await generatePool({
            standard,
            subjectName,
            questionCount: count,
            practiceConfig,
            generationLanguages: ['en']
        });
        const unique = [];
        const seen = new Set(excludeTexts);
        for (const question of Array.isArray(questions) ? questions : []) {
            const key = normalizeText(question?.questionText);
            if (!key || seen.has(key)) continue;
            seen.add(key);
            unique.push(question);
        }
        return unique;
    };

    const clampCount = (value, fallback) => {
        const number = Number(value);
        if (!Number.isFinite(number)) return fallback;
        return Math.min(Math.max(Math.round(number), 1), MAX_SUPPORT_PACK_COUNT);
    };
    // Which students a pack (or its draft) is for: the ones asked for, or the
    // whole round, always limited to the round.
    // whole round, always limited to the round and to the class as it is now.
    const resolvePackStudents = ({ cycle, body }) => {
        const cycleStudentIds = (Array.isArray(cycle.students) ? cycle.students : []).map(toId).filter(Boolean);
        const requested = Array.isArray(body.studentIds) ? body.studentIds.map(toId).filter(Boolean) : [];
        const studentIds = requested.length > 0 ? Array.from(new Set(requested)) : cycleStudentIds;
        const outside = studentIds.filter((studentId) => !cycleStudentIds.includes(studentId));
        assertCondition(outside.length === 0, 400, 'Some students are not in this support cycle', {
            code: 'SUPPORT_PACK_UNKNOWN_STUDENT',
            details: { studentIds: outside }
        });
        assertCondition(studentIds.length > 0, 400, 'Choose at least one student', {
            code: 'SUPPORT_PACK_NO_STUDENTS'
        });
        return studentIds;
    };

    const buildQuestions = async ({
        req,
        cycle,
        standard,
        subjectName,
        studentIds,
        practiceCount,
        recheckCount,
        questionSource
    }) => {
        const [missedTexts, seen] = await Promise.all([
            loadMissedTexts({ req, cycle, studentIds }),
            loadSeenInSkillpath({ req, studentIds })
        ]);
        const reusable = await loadReusableQuestions({ req, cycle, missedTexts, standardCode: standard.code });
        const { practice, recheck } = splitReady({ reusable, seen, practiceCount, recheckCount });

        if (questionSource !== 'draft_rest') {
            assertCondition(practice.length >= practiceCount, 400, 'Not enough ready practice questions', {
                code: 'SUPPORT_PACK_NOT_ENOUGH_QUESTIONS',
                details: { item: 'practice', available: practice.length, requested: practiceCount }
            });
            assertCondition(recheck.length >= recheckCount, 400, 'Not enough ready re-check questions', {
                code: 'SUPPORT_PACK_NOT_ENOUGH_QUESTIONS',
                details: {
                    item: 'recheck',
                    available: recheck.length,
                    requested: recheckCount,
                    seenInSkillpath: reusable.filter((question) => wasSeenInSkillpath(seen, question.questionText)).length
                }
            });
            return { practice, recheck, recheckDraftedByAi: false, practiceAiStart: practice.length, recheckAiStart: recheck.length };
        }

        const practiceMissing = Math.max(0, practiceCount - practice.length);
        const recheckMissing = Math.max(0, recheckCount - recheck.length);
        if (practiceMissing === 0 && recheckMissing === 0) {
            return { practice, recheck, recheckDraftedByAi: false, practiceAiStart: practice.length, recheckAiStart: recheck.length };
        }

        const exclude = new Set([
            ...missedTexts,
            ...practice.map((question) => normalizeText(question.questionText)),
            ...recheck.map((question) => normalizeText(question.questionText))
        ]);
        const drafted = await generateMissing({
            standard,
            subjectName,
            count: practiceMissing + recheckMissing,
            excludeTexts: exclude,
            practiceConfig: { allowedQuestionTypes: ['multiple_choice', 'true_false'] }
        });
        // New drafts already seen in SkillPath may only join the practice.
        const generated = [
            ...drafted.filter((question) => wasSeenInSkillpath(seen, question.questionText)).slice(0, practiceMissing),
            ...drafted.filter((question) => !wasSeenInSkillpath(seen, question.questionText))
        ];
        assertCondition(
            generated.length >= practiceMissing + recheckMissing,
            502,
            'The AI could not draft the missing questions. Nothing was sent.',
            { code: 'AI_GENERATION_FAILED', details: { drafted: generated.length } }
        );

        const generatedPractice = generated.slice(0, practiceMissing);
        const generatedRecheck = generated.slice(practiceMissing, practiceMissing + recheckMissing);
        return {
            practice: [...practice, ...generatedPractice],
            recheck: [...recheck, ...generatedRecheck],
            practiceAiStart: practice.length,
            recheckAiStart: recheck.length,
            recheckDraftedByAi: recheckMissing > 0
        };
    };

    const createPack = async ({ req, id, body = {} }) => {
        const cycle = await loadCycle({ req, id });
        assertCondition(cycle.status === 'open', 409, 'This reteach cycle is closed', {
            code: 'RETEACH_CYCLE_CLOSED'
        });
        assertCondition(!lastAction(cycle, 'recheck'), 409, 'This cycle already has a support pack', {
            code: 'SUPPORT_PACK_EXISTS'
        });

        // Sending a reviewed draft: the questions are the ones the teacher kept,
        // nothing is drafted again.
        const fromDraft = body.fromDraft === true || body.fromDraft === 'true';
        const reviewed = fromDraft ? pickReviewedDraft(cycle.draftPack, body) : null;

        const studentIds = resolvePackStudents({ cycle, body });
        if (reviewed) {
            // Students may have met a drafted question in SkillPath since.
            const seen = await loadSeenInSkillpath({ req, studentIds });
            const fresh = reviewed.recheck.filter((question) => !wasSeenInSkillpath(seen, question.questionText));
            assertCondition(fresh.length > 0, 400, 'The students already met every re-check question in SkillPath', {
                code: 'SUPPORT_PACK_NOT_ENOUGH_QUESTIONS',
                details: { item: 'recheck', available: 0, requested: reviewed.recheck.length, seenInSkillpath: reviewed.recheck.length }
            });
            reviewed.recheck = fresh;
        }

        const atLimit = await listStudentsAtLimit({ req, cycle, studentIds });
        assertCondition(atLimit.length < studentIds.length, 409, 'The reassessment limit for this standard is reached', {
            code: 'REASSESSMENT_CAP_REACHED'
        });

        const practiceCount = reviewed
            ? reviewed.practice.length
            : clampCount(body.practiceCount, SUPPORT_PACK_DEFAULTS.practiceCount);
        const recheckCount = reviewed
            ? reviewed.recheck.length
            : clampCount(body.recheckCount, SUPPORT_PACK_DEFAULTS.recheckCount);
        const sessionType = (reviewed ? reviewed.sessionType : body.sessionType) === 'homework' ? 'homework' : 'classwork';
        const questionSource = body.questionSource === 'draft_rest' ? 'draft_rest' : 'reuse';

        const [context, visibleStudents, existingPractice] = await Promise.all([
            loadStandardContext({ req, cycle }),
            resolveStudents({ req, cycle }),
            Promise.resolve(lastAction(cycle, 'practice'))
        ]);
        const assignedIds = studentIds.filter((studentId) => visibleStudents.some((student) => student.id === studentId));
        const checkedIds = assignedIds.filter((studentId) => !atLimit.includes(studentId));
        assertCondition(checkedIds.length > 0, 400, 'None of the students are still in this class', {
            code: 'SUPPORT_PACK_NO_STUDENTS'
        });

        const resolvedTeacherId = await resolvePackTeacher({ req, cycle, classDoc: context.classDoc });

        const { practice, recheck, recheckDraftedByAi } = reviewed || await buildQuestions({
            req,
            cycle,
            standard: context.standard,
            subjectName: context.subjectName,
            studentIds: assignedIds,
            practiceCount,
            recheckCount,
            questionSource
        });
        const baseCreate = {
            schoolId: req.schoolId,
            actorUserId: req.user?._id || null,
            standard: context.standard,
            subjectId: toId(cycle.subject),
            subjectName: context.subjectName,
            teacherId: resolvedTeacherId,
            classId: toId(cycle.class),
            students: assignedIds,
            dueDate: null,
            instructions: '',
            academicYear: String(cycle.academicYear || ''),
            semester: null,
            gradebookCategory: null,
            aiLanguages: ['en'],
            notifyParents: false,
            notifyStudents: true
        };

        let practiceAssignment = null;
        if (existingPractice) {
            practiceAssignment = { _id: existingPractice.refId };
        } else {
            const practiceResult = await createAssignment({
                ...baseCreate,
                title: buildTitle({
                    standard: context.standard,
                    classDoc: context.classDoc,
                    sessionType
                }),
                practiceConfig: { sessionType, questionLimit: practiceCount },
                questionWorkflow: { requireApprovalBeforeStudentAccess: false, status: 'published' },
                failOnGenerationError: true,
                importedQuestions: practice
            });
            practiceAssignment = practiceResult.assignment;
        }

        let recheckAssignment = null;
        try {
            const recheckResult = await createAssignment({
                ...baseCreate,
                students: checkedIds,
                title: buildTitle({
                    standard: context.standard,
                    classDoc: context.classDoc,
                    sessionType: 'assessment'
                }),
                practiceConfig: { sessionType: 'assessment', questionLimit: recheckCount },
                assessmentConfig: {},
                questionWorkflow: recheckDraftedByAi
                    ? { requireApprovalBeforeStudentAccess: true, status: 'draft' }
                    : { requireApprovalBeforeStudentAccess: false, status: 'published' },
                failOnGenerationError: true,
                importedQuestions: recheck
            });
            recheckAssignment = recheckResult.assignment;
            recheckAssignment.supportLink = {
                reteachCycle: cycle._id,
                unlockAfter: practiceAssignment._id
            };
            await recheckAssignment.save();
        } catch {
            // The practice is real; booking the re-check failed and must be
            // shown as a partial result, never as success. A half-created
            // re-check is never left visible to students.
            if (recheckAssignment?._id) {
                await models.StandardAssignment.updateOne(
                    { _id: recheckAssignment._id, school: req.schoolId },
                    { $set: { isActive: false } }
                ).catch(() => {});
            }
            if (!existingPractice) {
                await models.ReteachCycle.updateOne(
                    { _id: cycle._id, school: req.schoolId },
                    {
                        $push: {
                            actions: {
                                type: 'practice',
                                refModel: 'StandardAssignment',
                                refId: practiceAssignment._id,
                                createdAt: now()
                            }
                        }
                    }
                );
            }
            return {
                complete: false,
                code: 'SUPPORT_PACK_PARTIAL',
                practiceSent: true,
                recheckSent: false,
                practiceAssignmentId: toId(practiceAssignment._id),
                studentCount: assignedIds.length,
                practiceCount,
                recheckCount
            };
        }

        const newActions = [];
        if (!existingPractice) {
            newActions.push({
                type: 'practice',
                refModel: 'StandardAssignment',
                refId: practiceAssignment._id,
                createdAt: now()
            });
        }
        newActions.push({
            type: 'recheck',
            refModel: 'StandardAssignment',
            refId: recheckAssignment._id,
            ...(checkedIds.length < cycle.students.length ? { students: checkedIds } : {}),
            createdAt: now()
        });
        await models.ReteachCycle.updateOne(
            { _id: cycle._id, school: req.schoolId },
            reviewed
                ? { $push: { actions: { $each: newActions } }, $set: { draftPack: null } }
                : { $push: { actions: { $each: newActions } } }
        );

        return {
            complete: true,
            practiceAssignmentId: toId(practiceAssignment._id),
            recheckAssignmentId: toId(recheckAssignment._id),
            recheckPendingApproval: recheckDraftedByAi,
            practiceCount,
            recheckCount,
            studentCount: assignedIds.length
        };
    };

    // Teaching status (new scoring): draft the practice and the re-check for
    // the round and hold them on the round for the teacher to review. Nothing
    // is created for students here.
    const draftPack = async ({ req, id, body = {} }) => {
        const cycle = await loadCycle({ req, id });
        assertCondition(cycle.status === 'open', 409, 'This reteach cycle is closed', {
            code: 'RETEACH_CYCLE_CLOSED'
        });
        assertCondition(!lastAction(cycle, 'recheck'), 409, 'This cycle already has a support pack', {
            code: 'SUPPORT_PACK_EXISTS'
        });
        const studentIds = resolvePackStudents({ cycle, body });
        assertCondition(!(await isCapReached({ req, cycle, studentIds })), 409, 'The reassessment limit for this standard is reached', {
            code: 'REASSESSMENT_CAP_REACHED'
        });

        const practiceCount = clampCount(body.practiceCount, SUPPORT_PACK_DEFAULTS.practiceCount);
        const recheckCount = clampCount(body.recheckCount, SUPPORT_PACK_DEFAULTS.recheckCount);
        const sessionType = body.sessionType === 'homework' ? 'homework' : 'classwork';
        const questionSource = body.questionSource === 'reuse' ? 'reuse' : 'draft_rest';

        const [context, visibleStudents] = await Promise.all([
            loadStandardContext({ req, cycle }),
            resolveStudents({ req, cycle })
        ]);
        const assignedIds = studentIds.filter((studentId) => visibleStudents.some((student) => student.id === studentId));
        assertCondition(assignedIds.length > 0, 400, 'None of the students are still in this class', {
            code: 'SUPPORT_PACK_NO_STUDENTS'
        });

        const built = await buildQuestions({
            req,
            cycle,
            standard: context.standard,
            subjectName: context.subjectName,
            studentIds: assignedIds,
            practiceCount,
            recheckCount,
            questionSource
        });
        const draft = {
            studentIds: assignedIds,
            sessionType,
            practice: built.practice,
            recheck: built.recheck,
            practiceAiStart: Number(built.practiceAiStart ?? built.practice.length),
            recheckAiStart: Number(built.recheckAiStart ?? built.recheck.length),
            createdAt: now(),
            createdBy: req.user?._id || null
        };
        await models.ReteachCycle.updateOne(
            { _id: cycle._id, school: req.schoolId },
            { $set: { draftPack: draft } }
        );
        return serializeDraft(draft);
    };

    const discardDraft = async ({ req, id }) => {
        const cycle = await loadCycle({ req, id });
        await models.ReteachCycle.updateOne(
            { _id: cycle._id, school: req.schoolId },
            { $set: { draftPack: null } }
        );
        return { discarded: true };
    };

    return {
        getPreview,
        createPack,
        draftPack,
        discardDraft,
        isCapReached,
        listStudentsAtLimit,
        loadMissedTexts,
        loadReusableQuestions,
        loadSeenInSkillpath,
        loadStandardContext,
        resolvePackTeacher
    };
};

export const supportPackService = createSupportPackService();

export default supportPackService;
