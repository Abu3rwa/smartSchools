import mongoose from 'mongoose';
import PracticeSession from '../models/PracticeSession.js';
import PlpInteraction from '../models/PlpInteraction.js';
import PlpStudentRecord from '../models/PlpStudentRecord.js';
import PlpTask from '../models/PlpTask.js';
import ReadingAssignment from '../models/ReadingAssignment.js';
import ReadingCompletion from '../models/ReadingCompletion.js';
import ReadingFluencyProgress from '../models/ReadingFluencyProgress.js';
import ReadingProgressState from '../models/ReadingProgressState.js';
import SpellingSession from '../models/SpellingSession.js';
import StandardAssignment from '../models/StandardAssignment.js';
import StandardsGradebookEntry from '../models/StandardsGradebookEntry.js';
import Student from '../models/Student.js';
import WritingAssignment from '../models/WritingAssignment.js';
import WritingProject from '../models/WritingProject.js';
// Named by a ref below, so they must be loaded before a populate.
import '../models/SimplifiedText.js';
import '../models/Standard.js';
import { withoutCode } from '../utils/questionQuality.js';
import { isAssessmentResultVisible } from './assessment/resultVisibility.js';
import { summarizePracticeSessions } from './practicePlan.js';

/**
 * A task can name one piece of work that the student already has: a spelling
 * test, a reading, a writing, or a practice or test from Academic Excellence.
 * Only the link is saved with the task. The title and the progress are read
 * each time, so they are never old.
 *
 * The task is marked done by itself once the student has finished the work.
 * This happens when the task is next read, so spelling, reading, writing and
 * practice need to know nothing about plans. It happens once for each link: a
 * task that the teacher opens again stays open.
 */
export const WORK_KINDS = ['spelling', 'reading', 'writing', 'academic'];
const MAX_CHOICES = 30;
const DONE_TASKS = ['completed', 'reviewed'];
const FINISHED_WORK = ['done', 'handed_in'];
const HANDED_IN = ['submitted', 'released'];

const toId = (value) => (value ? String(value._id || value) : '');
const refuse = (message, code) => Object.assign(new Error(message), { statusCode: 400, code });
const pairKey = (assignment, student) => `${toId(assignment)}:${toId(student)}`;
const byPair = (rows) => new Map(rows.map((row) => [pairKey(row.assignment, row.student), row]));
const hasStudent = (row, studentId) => (row.students || []).some((student) => toId(student) === toId(studentId));
const scoreOf = (correct, total) => (Number(total) > 0 ? { correct: Number(correct) || 0, total: Number(total) } : null);

// The student hears about feedback only once the teacher has published it.
const WRITING_STATES = {
    not_started: 'not_started',
    drafting: 'started',
    submitted: 'sent',
    feedback_ready: 'sent',
    feedback_published: 'improving',
    revising: 'improving',
    compared: 'improving',
    ready_for_notebook: 'improving',
    awaiting_notebook_check: 'sent',
    completed: 'done'
};

const idsIn = (ids) => (ids ? { _id: { $in: ids } } : {});
const inYear = (academicYear) => (academicYear ? { academicYear } : {});
const most = (ids) => (ids ? ids.length : MAX_CHOICES);

// Each kind: `find` gives the work these students have now, `isOf` whether a
// row is one student's, `progress` a reader of one student's state and score.
const KINDS = {
    spelling: {
        find: ({ schoolId, studentIds, ids }) => SpellingSession.find({
            school: schoolId, student: { $in: studentIds }, status: { $in: ['scheduled', 'in-progress', 'completed'] }, ...idsIn(ids)
        }).select('student status assessmentType curriculumWeek scheduledAt startedAt correctCount mistakeCount')
            .sort({ startedAt: -1 }).limit(most(ids)).lean(),
        isOf: (row, studentId) => toId(row.student) === toId(studentId),
        // The page writes the name of a spelling test in its own language.
        facts: (row) => ({ title: '', spelling: { type: row.assessmentType || 'spelling-assessment', week: row.curriculumWeek || null }, dueAt: row.scheduledAt || null }),
        progress: async () => (row) => ({
            state: { scheduled: 'not_started', 'in-progress': 'started', completed: 'done' }[row.status],
            score: row.status === 'completed' ? scoreOf(row.correctCount, (row.correctCount || 0) + (row.mistakeCount || 0)) : null,
            to: '/portal/spelling/student'
        })
    },
    reading: {
        find: async ({ schoolId, studentIds, ids, academicYear }) => {
            const now = new Date();
            const rows = await ReadingAssignment.find({
                school: schoolId, students: { $in: studentIds }, isActive: true, ...idsIn(ids), ...inYear(academicYear)
            }).select('text students dueDate isPublished publishAt').populate('text', 'title').sort({ createdAt: -1 }).limit(most(ids)).lean();
            return rows.filter((row) => row.text && row.isPublished !== false && (!row.publishAt || new Date(row.publishAt) <= now));
        },
        isOf: hasStudent,
        facts: (row) => ({ title: row.text.title || '', dueAt: row.dueDate || null }),
        progress: async (scope) => {
            const [completions, states, fluency] = await Promise.all([
                ReadingCompletion.find(scope).select('assignment student correctCount totalCount completedAt').lean(),
                ReadingProgressState.find(scope).select('assignment student').lean(),
                ReadingFluencyProgress.find(scope).select('assignment student readings').lean()
            ]);
            const completed = byPair(completions.filter((row) => row.completedAt));
            const started = new Set([...states, ...fluency.filter((row) => row.readings > 0)].map((row) => pairKey(row.assignment, row.student)));
            return (row, studentId) => {
                const key = pairKey(row, studentId);
                const done = completed.get(key);
                return {
                    state: done ? 'done' : started.has(key) ? 'started' : 'not_started',
                    score: done ? scoreOf(done.correctCount, done.totalCount) : null,
                    to: `/portal/reading/view/${toId(row.text)}?assignmentId=${toId(row)}`
                };
            };
        }
    },
    writing: {
        find: ({ schoolId, studentIds, ids, academicYear }) => WritingAssignment.find({
            school: schoolId, students: { $in: studentIds }, isActive: true, isTemplate: { $ne: true }, ...idsIn(ids), ...inYear(academicYear)
        }).select('title students dueDate').sort({ createdAt: -1 }).limit(most(ids)).lean(),
        isOf: hasStudent,
        facts: (row) => ({ title: row.title || '', dueAt: row.dueDate || null }),
        progress: async (scope) => {
            const projects = byPair(await WritingProject.find(scope).select('assignment student stage').lean());
            return (row, studentId) => {
                const project = projects.get(pairKey(row, studentId));
                return {
                    state: WRITING_STATES[project?.stage] || 'not_started',
                    score: null,
                    // A writing that was never opened starts from the student's writing page.
                    to: project ? `/portal/writing/project/${toId(project)}` : '/portal/writing'
                };
            };
        }
    },
    academic: {
        find: async ({ schoolId, studentIds, ids, academicYear }) => {
            const students = await Student.find({ school: schoolId, _id: { $in: studentIds } }).select('currentClass').lean();
            const classOf = new Map(students.map((row) => [toId(row), toId(row.currentClass)]));
            const rows = await StandardAssignment.find({
                school: schoolId, class: { $in: [...new Set([...classOf.values()].filter(Boolean))] }, isActive: true, ...idsIn(ids), ...inYear(academicYear)
            }).select('title class students standard dueDate practiceConfig.sessionType assessmentConfig questionWorkflow.status questionWorkflow.requireApprovalBeforeStudentAccess')
                .populate('standard', 'code name').sort({ createdAt: -1 }).lean();
            const takers = (row) => studentIds.filter((studentId) => classOf.get(toId(studentId)) === toId(row.class)
                && (!row.students?.length || hasStudent(row, studentId))).map(toId);
            return rows.map((row) => ({ ...row, takers: takers(row) }))
                .filter((row) => row.takers.length > 0 && (row.questionWorkflow?.status === 'published' || row.questionWorkflow?.requireApprovalBeforeStudentAccess === false))
                .slice(0, most(ids));
        },
        isOf: (row, studentId) => row.takers.includes(toId(studentId)),
        facts: (row) => ({
            title: withoutCode(row.title, row.standard?.code) || row.title || '',
            skill: row.standard ? withoutCode(row.standard.name, row.standard.code) || row.standard.name : '',
            dueAt: row.dueDate || null
        }),
        progress: async (scope, { forStudent }) => {
            const [sessions, entries] = await Promise.all([
                PracticeSession.find(scope).select('assignment student status questionsAnswered correctCount startedAt createdAt').lean(),
                StandardsGradebookEntry.find(scope).select('assignment student status score maxScore releasedAt metadata.pendingReviewCount').lean()
            ]);
            const sessionsOf = sessions.reduce((map, row) => {
                const key = pairKey(row.assignment, row.student);
                return map.set(key, [...(map.get(key) || []), row]);
            }, new Map());
            const entryOf = byPair(entries);
            return (row, studentId) => {
                const key = pairKey(row, studentId);
                const to = `/portal/practice/${toId(row)}`;
                if (row.practiceConfig?.sessionType === 'assessment') {
                    const entry = entryOf.get(key);
                    if (!HANDED_IN.includes(entry?.status)) {
                        return { state: entry?.status === 'in_progress' ? 'started' : 'not_started', score: null, to };
                    }
                    // A student sees the score of a test only when the teacher has released it.
                    const isVisible = isAssessmentResultVisible(row.assessmentConfig, entry);
                    return {
                        state: isVisible ? 'done' : 'handed_in',
                        score: (isVisible || !forStudent) && entry.score !== null && entry.score !== undefined ? scoreOf(entry.score, entry.maxScore) : null,
                        to: isVisible ? `/portal/my-assignments/${toId(row)}/results` : ''
                    };
                }
                const own = sessionsOf.get(key) || [];
                const { isComplete, answered, correct } = summarizePracticeSessions(own);
                return {
                    state: isComplete ? 'done' : answered > 0 ? 'started' : 'not_started',
                    score: isComplete ? scoreOf(correct, answered) : null,
                    to
                };
            };
        }
    }
};

/** What the teacher can choose from: the work this student has this year and has not finished. */
export const listTaskWork = async ({ schoolId, studentId, academicYear }) => {
    const lists = await Promise.all(WORK_KINDS.map(async (kind) => {
        const rows = await KINDS[kind].find({ schoolId, studentIds: [studentId], academicYear });
        if (rows.length === 0) return [];
        const progress = await KINDS[kind].progress({ school: schoolId, student: { $in: [studentId] }, assignment: { $in: rows.map((row) => row._id) } }, {});
        return rows.filter((row) => !FINISHED_WORK.includes(progress(row, studentId).state))
            .map((row) => ({ kind, id: toId(row), ...KINDS[kind].facts(row) }));
    }));
    return lists.flat();
};

/** Checks that the chosen work is this student's own before it is saved. */
export const resolveTaskWork = async ({ schoolId, studentId, submitted, current = null }) => {
    if (!submitted) return null;
    const kind = String(submitted.kind || '');
    const targetId = String(submitted.targetId || '');
    if (!WORK_KINDS.includes(kind) || !mongoose.isValidObjectId(targetId)) {
        throw refuse('Choose the work from the list.', 'WORK_UNKNOWN');
    }
    // A link that was already there can stay, even when the work has closed.
    if (current?.kind === kind && toId(current.targetId) === targetId) return { kind, targetId, doneAt: current.doneAt || null };
    const rows = await KINDS[kind].find({ schoolId, studentIds: [studentId], ids: [targetId] });
    if (!rows.some((row) => KINDS[kind].isOf(row, studentId))) {
        throw refuse('This student does not have this work now. Choose another one.', 'WORK_NOT_FOUND');
    }
    return { kind, targetId };
};

/** Marks these tasks done, except in a closed round. Gives back the ids that changed. */
const finishTasks = async ({ schoolId, tasks }) => {
    if (tasks.length === 0) return new Set();
    const [open, students] = await Promise.all([
        PlpStudentRecord.find({ school: schoolId, _id: { $in: tasks.map((task) => toId(task.plpRecord)) }, status: { $ne: 'locked' } }).select('_id').lean(),
        Student.find({ school: schoolId, _id: { $in: tasks.map((task) => toId(task.student)) } }).select('user').lean()
    ]);
    const isOpen = new Set(open.map(toId));
    const userOf = new Map(students.map((row) => [toId(row), row.user]));
    const now = new Date();
    const changed = await Promise.all(tasks.filter((task) => isOpen.has(toId(task.plpRecord))).map(async (task) => {
        // The same task can be read twice at once. Only the first read changes it.
        const { modifiedCount } = await PlpTask.updateOne(
            { _id: task._id, school: schoolId, status: task.status, 'linkedWork.targetId': task.linkedWork.targetId, 'linkedWork.doneAt': null },
            { $set: { status: 'completed', completedAt: now, 'linkedWork.doneAt': now } }
        );
        if (!modifiedCount) return null;
        const actor = userOf.get(toId(task.student));
        if (actor) {
            await PlpInteraction.create({
                school: schoolId, plpRecord: toId(task.plpRecord), plpGoal: toId(task.plpGoal) || null, plpTask: task._id, actorRole: 'student', actor,
                actionType: 'status_change', visibility: 'student_visible', payload: { from: task.status, to: 'completed', byWork: task.linkedWork.kind }
            });
        }
        return toId(task);
    }));
    return new Set(changed.filter(Boolean));
};

/**
 * Adds `work` to each task that names one: what it is, how far the student is,
 * and where the student opens it. Work that was removed or closed has the
 * state "closed" and no title, so a hidden reading stays hidden.
 */
export const withTaskWork = async ({ schoolId, tasks, forStudent = false }) => {
    const linked = tasks.filter((task) => KINDS[task?.linkedWork?.kind]);
    if (linked.length === 0) return tasks;
    const readers = new Map(await Promise.all([...new Set(linked.map((task) => task.linkedWork.kind))].map(async (kind) => {
        const own = linked.filter((task) => task.linkedWork.kind === kind);
        const studentIds = [...new Set(own.map((task) => toId(task.student)))];
        const ids = [...new Set(own.map((task) => toId(task.linkedWork.targetId)))];
        const [rows, progress] = await Promise.all([
            KINDS[kind].find({ schoolId, studentIds, ids }),
            KINDS[kind].progress({ school: schoolId, student: { $in: studentIds }, assignment: { $in: ids } }, { forStudent })
        ]);
        return [kind, { rows: new Map(rows.map((row) => [toId(row), row])), progress }];
    })));
    const workOf = ({ linkedWork: { kind, targetId }, student }) => {
        const { rows, progress } = readers.get(kind);
        const row = rows.get(toId(targetId));
        const work = { kind, id: toId(targetId) };
        if (!row || !KINDS[kind].isOf(row, student)) return { ...work, title: '', state: 'closed', score: null, to: '' };
        return { ...work, ...KINDS[kind].facts(row), ...progress(row, student) };
    };
    const workById = new Map(linked.map((task) => [toId(task), workOf(task)]));
    const finished = await finishTasks({
        schoolId,
        tasks: linked.filter((task) => !task.linkedWork.doneAt && !DONE_TASKS.includes(task.status) && FINISHED_WORK.includes(workById.get(toId(task)).state))
    });
    const now = new Date();
    return tasks.map((task) => {
        if (!workById.has(toId(task))) return task;
        return { ...task, ...(finished.has(toId(task)) ? { status: 'completed', completedAt: now, updatedAt: now } : {}), work: workById.get(toId(task)) };
    });
};

/** For PDFs, Word files and emails, which read the tasks by themselves. */
export const finishLinkedTasks = async ({ schoolId, filter }) => {
    const tasks = await PlpTask.find({ ...filter, school: schoolId, status: { $nin: DONE_TASKS }, 'linkedWork.doneAt': null, 'linkedWork.targetId': { $exists: true } })
        .select('plpRecord plpGoal student status linkedWork').lean();
    await withTaskWork({ schoolId, tasks });
};
