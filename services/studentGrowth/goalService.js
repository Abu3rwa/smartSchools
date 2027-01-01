import PlpGoal from '../../models/PlpGoal.js';
import PlpInteraction from '../../models/PlpInteraction.js';
import PlpStudentRecord from '../../models/PlpStudentRecord.js';
import PlpTask from '../../models/PlpTask.js';
import Class from '../../models/Class.js';
import PlpTraitConfig from '../../models/PlpTraitConfig.js';
import ReteachCycle from '../../models/ReteachCycle.js';
import Standard from '../../models/Standard.js';
import Student from '../../models/Student.js';
import { NOTIFICATION_TYPES } from '../../constants/notificationTypes.js';
import { withoutCode } from '../../utils/questionQuality.js';
import { unitResultsService } from '../curriculumLoop/unitResultsService.js';
import { assertGoalWriteAccess } from '../plpAccessService.js';
import { writePlpAudit } from '../plpAuditService.js';
import { withTaskWork } from '../plpTaskWorkService.js';
import { queueTaskNotification } from '../plpTaskNotificationService.js';
import { countByStandard, loadClassPacks, uniqueQuestions } from '../skillpath/classPacks.js';
import { fullName, recordForStudent } from './noteService.js';
import { canSeeGoal, growthError, requireClass } from './scopeService.js';

const toId = (value) => (value ? String(value._id || value) : '');

const DONE_TASKS = new Set(['completed', 'reviewed']);
const UNSENT_TASKS = ['assigned', 'in_progress', 'needs_revision'];

const GOAL_FIELDS = 'plpRecord goalType title description successCriteria linkedTraitCodes linkedSubjectId linkedStandardIds '
    + 'targetDate checkInDate lastReviewedAt reviewOutcome reviewNote status createdAt milestones baselineNote '
    + 'teacherProgressNote linkedPractice';

export const taskDto = (task, now = new Date()) => ({
    id: toId(task),
    title: task.title,
    instructions: task.instructions || '',
    status: task.status,
    done: DONE_TASKS.has(task.status),
    late: UNSENT_TASKS.includes(task.status) && Boolean(task.dueDate) && new Date(task.dueDate) < now,
    dueAt: task.dueDate || null,
    studentNote: [task.studentCompletionNote, task.studentComment].filter(Boolean).join('\n'),
    feedback: task.teacherFeedback || '',
    followUp: task.teacherFollowUpAction || '',
    noticeFailed: task.notificationStatus === 'failed',
    work: task.work || null,
    updatedAt: task.updatedAt
});

/** The day to look at a goal again, and whether it has come. */
const checkOf = (goal, now) => {
    const at = goal.checkInDate || goal.targetDate || null;
    const due = Boolean(at) && goal.status === 'active' && new Date(at) <= now
        && (!goal.lastReviewedAt || new Date(goal.lastReviewedAt) < new Date(at));
    return { at, due };
};

const skillNames = async (goals) => {
    const ids = [...new Set(goals.flatMap((goal) => (goal.linkedStandardIds || []).map(toId)))];
    if (ids.length === 0) return new Map();
    const rows = await Standard.find({ _id: { $in: ids } }).select('name code').lean();
    return new Map(rows.map((row) => [toId(row), withoutCode(row.name, row.code) || row.name]));
};

/**
 * The goals and tasks these people may see: every goal of a homeroom class,
 * and only the academic goals of their own subject in other classes.
 */
export const loadGoals = async ({ req, scope, classes, studentId = '', statuses = ['active'] }) => {
    const readable = classes.filter((row) => row.level !== 'none');
    if (readable.length === 0) return [];
    const classById = new Map(readable.map((row) => [row.id, row]));
    const records = await PlpStudentRecord.find({
        school: req.schoolId,
        academicYear: scope.academicYear,
        class: { $in: [...classById.keys()] },
        ...(studentId ? { student: studentId } : {})
    }).select('student class status').lean();
    if (records.length === 0) return [];
    const recordById = new Map(records.map((row) => [toId(row), row]));

    const goals = (await PlpGoal.find({
        school: req.schoolId, plpRecord: { $in: [...recordById.keys()] }, status: { $in: statuses }
    }).select(GOAL_FIELDS).populate('linkedSubjectId', 'name').sort({ createdAt: -1 }).lean())
        .filter((goal) => canSeeGoal(classById.get(toId(recordById.get(toId(goal.plpRecord)).class)), goal));
    if (goals.length === 0) return [];

    const codes = [...new Set(goals.flatMap((goal) => goal.linkedTraitCodes || []))];
    const [tasks, traits, skills] = await Promise.all([
        PlpTask.find({ school: req.schoolId, plpGoal: { $in: goals.map((goal) => goal._id) } }).sort({ createdAt: 1 }).lean()
            .then((rows) => withTaskWork({ schoolId: req.schoolId, tasks: rows })),
        codes.length ? PlpTraitConfig.find({ school: req.schoolId, code: { $in: codes } }).select('name code').lean() : [],
        skillNames(goals)
    ]);
    const traitByCode = new Map(traits.map((row) => [row.code, { id: toId(row), name: row.name, code: row.code }]));
    const now = new Date();
    const tasksByGoal = tasks.reduce((map, task) => {
        const key = toId(task.plpGoal);
        return map.set(key, [...(map.get(key) || []), task]);
    }, new Map());

    return goals.map((goal) => {
        const record = recordById.get(toId(goal.plpRecord));
        const own = (tasksByGoal.get(toId(goal)) || []).map((task) => taskDto(task, now));
        const standardId = toId(goal.linkedStandardIds?.[0]);
        return {
            id: toId(goal),
            recordId: toId(record),
            recordStatus: record.status,
            studentId: toId(record.student),
            classId: toId(record.class),
            kind: goal.goalType,
            title: goal.title,
            description: goal.description || '',
            successCriteria: goal.successCriteria || '',
            status: goal.status,
            traits: (goal.linkedTraitCodes || []).map((code) => traitByCode.get(code)).filter(Boolean),
            subject: goal.linkedSubjectId ? { id: toId(goal.linkedSubjectId), name: goal.linkedSubjectId.name || '' } : null,
            skill: standardId ? { id: standardId, name: skills.get(standardId) || '' } : null,
            check: checkOf(goal, now),
            startingPoint: goal.baselineNote || '',
            progressNote: goal.teacherProgressNote || '',
            targetDate: goal.targetDate || null,
            checkInDate: goal.checkInDate || null,
            milestones: (goal.milestones || []).map(({ title, status, targetDate, completedAt }) => ({
                title, status, targetDate: targetDate || null, completedAt: completedAt || null
            })),
            review: goal.lastReviewedAt
                ? { at: goal.lastReviewedAt, outcome: goal.reviewOutcome || '', note: goal.reviewNote || '' }
                : null,
            practice: goal.linkedPractice || [],
            createdAt: goal.createdAt,
            tasks: own,
            tasksDone: own.filter((task) => task.done).length
        };
    });
};

const STATUS_WORDS = {
    not_yet: 'not_yet', approaching: 'almost', met: 'met', meets: 'met', exceeds: 'met'
};

/** What the teacher's "Current status" grid says for one cell. */
export const cellStatus = (cell, policy) => {
    if (!cell) return null;
    if (cell.teachingStatus) return STATUS_WORDS[cell.teachingStatus.status] || null;
    const developing = Number(policy?.developingPercent) || 50;
    if (cell.level === 'not_yet' && Number(cell.latest?.percent) >= developing) return 'almost';
    return STATUS_WORDS[cell.level] || null;
};

/** The class-work status of one student's academic goals, from Academic Excellence. */
export const getGoalLevels = async ({ req, studentId, classId, results = unitResultsService }) => {
    const { scope, classroom } = await requireClass(req, classId);
    const goals = (await loadGoals({ req, scope, classes: [classroom], studentId, statuses: ['active', 'completed'] }))
        .filter((goal) => goal.kind === 'academic' && goal.skill && goal.subject);
    const standardsBySubject = goals.reduce((map, goal) => (
        map.set(goal.subject.id, new Set([...(map.get(goal.subject.id) || []), goal.skill.id]))
    ), new Map());
    const levels = {};
    await Promise.all([...standardsBySubject].map(async ([subjectId, standardIds]) => {
        try {
            const { cells, policy } = await results.getClassResults({
                req, classId, subjectId, academicYear: scope.academicYear, standardIds: [...standardIds]
            });
            for (const cell of cells) {
                if (toId(cell.studentId) !== String(studentId)) continue;
                levels[toId(cell.standardId)] = { status: cellStatus(cell, policy), results: cell.evidenceCount || 0 };
            }
        } catch (error) {
            // A homeroom teacher may not open every subject's results. The goal still shows.
            if (![403, 404].includes(error.statusCode || error.status)) throw error;
        }
    }));
    return levels;
};

/**
 * Skills that students still need, from Academic Excellence, without the
 * students who already have the goal or are in a support round for the skill.
 */
export const getSuggestedGoals = async ({ req, classId, subjectId, results = unitResultsService }) => {
    const { scope, classroom } = await requireClass(req, classId);
    if (!classroom.subjects.some((subject) => subject.id === String(subjectId))) {
        throw growthError(403, 'Choose one of your subjects.', 'SUBJECT_NOT_YOURS');
    }
    const [{ standards, students, cells, policy }, goals, rounds, classDoc] = await Promise.all([
        results.getClassResults({ req, classId, subjectId, academicYear: scope.academicYear }),
        loadGoals({ req, scope, classes: [classroom] }),
        ReteachCycle.find({ school: req.schoolId, class: classId, subject: subjectId, status: 'open' })
            .select('standard students').lean(),
        Class.findOne({ _id: classId, school: req.schoolId }).select('grade subjects').lean()
    ]);
    const { packs } = await loadClassPacks({ schoolId: req.schoolId, classes: [classDoc], subjectId });
    const questions = countByStandard(uniqueQuestions(packs));
    const names = new Map(students.map((row) => [toId(row.id), row.name]));
    const hasGoal = new Set(goals.filter((goal) => goal.skill).map((goal) => `${goal.studentId}:${goal.skill.id}`));
    const inRound = new Set(rounds.flatMap((row) => (row.students || []).map((id) => `${toId(id)}:${toId(row.standard)}`)));

    const skills = standards.map((standard) => {
        const id = toId(standard.id);
        const needs = cells
            .filter((cell) => toId(cell.standardId) === id && names.has(toId(cell.studentId)))
            .map((cell) => ({ id: toId(cell.studentId), name: names.get(toId(cell.studentId)), status: cellStatus(cell, policy) }))
            .filter((row) => ['not_yet', 'almost'].includes(row.status));
        const keyOf = (row) => `${row.id}:${id}`;
        const open = needs.filter((row) => !hasGoal.has(keyOf(row)) && !inRound.has(keyOf(row)));
        return {
            id,
            name: withoutCode(standard.name, standard.code) || standard.name,
            practiceQuestions: questions.get(id) || 0,
            students: open.sort((a, b) => (a.status === b.status ? a.name.localeCompare(b.name) : (a.status === 'not_yet' ? -1 : 1))),
            withGoal: needs.filter((row) => hasGoal.has(keyOf(row))).map((row) => row.name),
            inSupport: needs.filter((row) => !hasGoal.has(keyOf(row)) && inRound.has(keyOf(row))).map((row) => row.name)
        };
    }).filter((skill) => skill.students.length > 0);
    const weight = (skill) => skill.students.reduce((sum, row) => sum + (row.status === 'not_yet' ? 100 : 1), 0);
    return { skills: skills.sort((a, b) => weight(b) - weight(a) || a.name.localeCompare(b.name)) };
};

const giveTasks = async ({ req, goal, record, tasks }) => {
    const existing = await PlpTask.find({ school: req.schoolId, plpGoal: goal._id }).select('title').lean();
    const titles = new Set(existing.map((task) => task.title));
    for (const { title, dueDate } of tasks) {
        if (titles.has(title)) continue;
        titles.add(title);
        const task = await PlpTask.create({
            school: req.schoolId,
            plpGoal: goal._id,
            plpRecord: record._id,
            student: record.student,
            assignedByTeacher: req.user._id,
            title,
            dueDate: dueDate || null,
            createdBy: req.user._id
        });
        await queueTaskNotification({
            schoolId: req.schoolId,
            task,
            type: NOTIFICATION_TYPES.PLP_TASK_ASSIGNED,
            subject: 'New PLP task assigned',
            message: `A new task "${task.title}" has been assigned to you.`,
            actorId: req.user._id
        });
    }
};

const goalLink = async ({ req, classroom, payload }) => {
    if (payload.kind === 'character') {
        const trait = payload.traitId
            ? await PlpTraitConfig.findOne({ _id: payload.traitId, school: req.schoolId, isActive: true }).select('code').lean()
            : null;
        if (payload.traitId && !trait) throw growthError(400, 'Choose a trait from the list.', 'TRAIT_UNKNOWN');
        return { linkedTraitCodes: trait ? [trait.code] : [] };
    }
    if (!classroom.subjects.some((subject) => subject.id === payload.subjectId)) {
        throw growthError(400, 'Choose a subject for this goal.', 'SUBJECT_REQUIRED');
    }
    if (payload.standardId && !await Standard.exists({ _id: payload.standardId, subject: payload.subjectId })) {
        throw growthError(400, 'Choose a skill from the list.', 'SKILL_UNKNOWN');
    }
    return { linkedSubjectId: payload.subjectId, linkedStandardIds: payload.standardId ? [payload.standardId] : [] };
};

/**
 * Gives one goal, with its tasks, to one or more students of a class. The
 * request key makes a retry finish what is missing without doubling a goal,
 * and a student who already works on the skill is left out.
 */
export const giveGoal = async ({ req, payload }) => {
    const { scope, classroom } = await requireClass(req, payload.classId);
    if (!scope.canWritePlp) throw growthError(403, 'You can read goals here, but not add them.', 'READ_ONLY');
    const link = await goalLink({ req, classroom, payload });
    const students = await Student.find({
        _id: { $in: payload.studentIds }, school: req.schoolId, currentClass: classroom.id, status: 'active'
    }).select('firstName lastName').lean();
    if (students.length !== new Set(payload.studentIds).size) {
        throw growthError(400, 'One of the students is not in this class.', 'STUDENT_NOT_IN_CLASS');
    }
    const current = payload.standardId ? await loadGoals({ req, scope, classes: [classroom] }) : [];
    const copyOperationId = `growth:${payload.requestKey}`;
    const given = [];
    const skipped = [];
    for (const student of students) {
        const name = fullName(student);
        const record = await recordForStudent({ req, student, classId: classroom.id, academicYear: scope.academicYear });
        await assertGoalWriteAccess(
            { _id: req.user._id, school: req.schoolId, role: scope.isAdmin ? 'admin' : req.user.role },
            record,
            { goalType: payload.kind, linkedSubjectId: link.linkedSubjectId }
        );
        let goal = await PlpGoal.findOne({ school: req.schoolId, plpRecord: record._id, copyOperationId });
        if (!goal) {
            if (record.status === 'locked') {
                skipped.push({ name, reason: 'locked' });
                continue;
            }
            if (current.some((row) => row.studentId === toId(student) && row.skill?.id === payload.standardId)) {
                skipped.push({ name, reason: 'has_goal' });
                continue;
            }
            try {
                goal = await PlpGoal.create({
                    school: req.schoolId,
                    plpRecord: record._id,
                    goalType: payload.kind,
                    title: payload.title,
                    description: payload.description || '',
                    ...link,
                    checkInDate: payload.checkInDate ? new Date(payload.checkInDate) : null,
                    copyOperationId,
                    createdBy: req.user._id
                });
            } catch (error) {
                if (error.code !== 11000) throw error;
                goal = await PlpGoal.findOne({ school: req.schoolId, plpRecord: record._id, copyOperationId });
            }
            await PlpInteraction.create({
                school: req.schoolId,
                plpRecord: record._id,
                plpGoal: goal._id,
                actorRole: scope.isAdmin ? 'admin' : 'teacher',
                actor: req.user._id,
                actionType: 'status_change',
                visibility: 'internal',
                payload: { status: goal.status, goalType: goal.goalType, title: goal.title }
            });
            await writePlpAudit({
                school: req.schoolId, actor: req.user._id, action: 'goal_created', targetType: 'PlpGoal', targetId: goal._id,
                meta: { plpRecordId: record._id }
            });
        }
        await giveTasks({ req, goal, record, tasks: payload.tasks || [] });
        given.push({ name, goalId: toId(goal) });
    }
    return { given, skipped };
};

/** Tasks to read, tasks not sent in time, and goals whose check day has come. */
export const goalWork = (goals) => {
    const items = [];
    for (const goal of goals) {
        const base = {
            goalId: goal.id, goalTitle: goal.title, kind: goal.kind, studentId: goal.studentId, classId: goal.classId, recordId: goal.recordId
        };
        for (const task of goal.tasks) {
            if (task.status === 'submitted_by_student') items.push({ ...base, step: 'read', task, at: task.updatedAt });
            else if (task.late) items.push({ ...base, step: 'late', task, at: task.dueAt });
        }
        if (goal.check.due) items.push({ ...base, step: 'check', task: null, at: goal.check.at });
    }
    const order = { read: 0, late: 1, check: 2 };
    return items.sort((a, b) => order[a.step] - order[b.step] || new Date(a.at) - new Date(b.at));
};

