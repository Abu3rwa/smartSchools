import Class from '../../models/Class.js';
import PracticeSession from '../../models/PracticeSession.js';
import ReteachCycle from '../../models/ReteachCycle.js';
import StandardAssignment from '../../models/StandardAssignment.js';
import StandardsGradebookEntry from '../../models/StandardsGradebookEntry.js';
import Subject from '../../models/Subject.js';
import { getTeacherAssignments, resolveTeacherProfile } from '../../helpers/teacherScoping.js';
import { resolveRequestedAcademicYear } from '../../utils/academicYear.js';
import { assertCondition } from '../curriculum/curriculumErrors.js';
import { loadSupportProgress } from './reteachCycleService.js';

const toId = (value) => (value ? String(value) : '');

const MAX_ROUNDS = 200;
const KIND_BY_ACTION = { practice: 'practice', recheck: 'check' };

const sentItems = (round) => (round.actions || [])
    .filter((action) => KIND_BY_ACTION[action.type])
    .map((action) => ({ round, id: toId(action.refId), kind: KIND_BY_ACTION[action.type] }));

/**
 * The practice and quick checks a teacher sent from a support round, for the
 * Assignments page. They are not Assignment records, so that list never has them.
 */
export const createSupportWorkService = ({
    models = { Class, PracticeSession, ReteachCycle, StandardAssignment, StandardsGradebookEntry, Subject },
    resolveTeacher = resolveTeacherProfile,
    loadAssignments = getTeacherAssignments,
    resolveYear = resolveRequestedAcademicYear
} = {}) => {
    const listForTeacher = async ({ req, academicYear }) => {
        const year = resolveYear(academicYear, req.school);
        const teacher = await resolveTeacher(req);
        assertCondition(teacher, 404, 'Teacher profile not found', { code: 'TEACHER_PROFILE_NOT_FOUND' });

        const pairs = (await loadAssignments(teacher._id)).filter(({ classId, subjectId }) => classId && subjectId);
        if (pairs.length === 0) return { items: [] };

        const rounds = await models.ReteachCycle.find({
            school: req.schoolId,
            academicYear: year,
            status: { $ne: 'undone' },
            'actions.type': { $in: Object.keys(KIND_BY_ACTION) },
            $or: pairs.map(({ classId, subjectId }) => ({ class: classId, subject: subjectId }))
        })
            .select('class subject standard unitKey status students actions')
            .sort({ createdAt: -1 })
            .limit(MAX_ROUNDS)
            .lean();
        const sent = rounds.flatMap(sentItems);
        if (sent.length === 0) return { items: [] };

        const [assignments, progress, classes, subjects] = await Promise.all([
            models.StandardAssignment.find({
                _id: { $in: sent.map((item) => item.id) }, school: req.schoolId, isActive: true
            }).select('title dueDate assignedDate createdAt students').lean(),
            loadSupportProgress({ req, cycles: rounds, models }),
            models.Class.find({ _id: { $in: rounds.map((round) => round.class) }, school: req.schoolId }).select('name').lean(),
            models.Subject.find({ _id: { $in: rounds.map((round) => round.subject) }, school: req.schoolId }).select('name').lean()
        ]);
        const byId = (rows) => new Map(rows.map((row) => [toId(row._id), row]));
        const [assignmentById, classById, subjectById] = [assignments, classes, subjects].map(byId);

        const items = sent.filter((item) => assignmentById.has(item.id)).map(({ round, id, kind }) => {
            const assignment = assignmentById.get(id);
            const studentIds = (assignment.students?.length ? assignment.students : round.students || []).map(toId);
            const finished = kind === 'practice' ? progress.completedSessions : progress.submittedEntries;
            return {
                id,
                kind,
                title: assignment.title,
                classId: toId(round.class),
                className: classById.get(toId(round.class))?.name || '',
                subjectId: toId(round.subject),
                subjectName: subjectById.get(toId(round.subject))?.name || '',
                standardId: toId(round.standard),
                unitKey: round.unitKey,
                sentAt: assignment.assignedDate || assignment.createdAt || null,
                dueDate: assignment.dueDate || null,
                studentCount: studentIds.length,
                doneCount: studentIds.filter((studentId) => finished.has(`${id}:${studentId}`)).length,
                closed: round.status === 'closed'
            };
        });
        return { items: items.sort((a, b) => new Date(b.sentAt || 0) - new Date(a.sentAt || 0)) };
    };

    return { listForTeacher };
};

export const supportWorkService = createSupportWorkService();
