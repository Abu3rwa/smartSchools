import PlpEvidence from '../../models/PlpEvidence.js';
import Student from '../../models/Student.js';
import { toEntryDto } from '../behavior/teacherBehaviorService.js';
import { goalWork, loadGoals } from './goalService.js';
import { classStudents, fullName, listNotes, loadBehaviorEvents, startOfMonth } from './noteService.js';
import { listStudentRecords } from './recordService.js';
import { classesFor, getGrowthScope, growthError, requireClass } from './scopeService.js';

const toId = (value) => (value ? String(value._id || value) : '');
const DAY_MS = 24 * 60 * 60 * 1000;

// "See the pattern": this many problems in this many days.
export const PATTERN_DAYS = 14;
export const PATTERN_PROBLEMS = 3;

const mostCommon = (values) => {
    const counts = new Map();
    values.filter(Boolean).forEach((value) => counts.set(value, (counts.get(value) || 0) + 1));
    const [value, count] = [...counts].sort((a, b) => b[1] - a[1])[0] || [];
    return value ? { value, count } : null;
};

/** Students with several problems in a short time, and what the problems share. */
export const findPatterns = (problems) => {
    const byStudent = new Map();
    for (const row of problems) {
        const list = byStudent.get(row.student.id) || [];
        byStudent.set(row.student.id, [...list, row]);
    }
    return [...byStudent.values()]
        .filter((rows) => rows.length >= PATTERN_PROBLEMS)
        .map((rows) => {
            const place = mostCommon(rows.map((row) => row.place?.key));
            const category = mostCommon(rows.map((row) => row.category));
            return {
                student: { id: rows[0].student.id, name: rows[0].student.name },
                classId: rows[0].classId,
                count: rows.length,
                place: place ? { ...rows.find((row) => row.place?.key === place.value).place, count: place.count } : null,
                category: category?.count > 1 ? { key: category.value, count: category.count } : null
            };
        })
        .sort((a, b) => b.count - a.count || a.student.name.localeCompare(b.student.name));
};

const namesOf = async (schoolId, ids) => {
    const rows = ids.length
        ? await Student.find({ _id: { $in: [...new Set(ids)] }, school: schoolId, status: 'active' }).select('firstName lastName').lean()
        : [];
    return new Map(rows.map((row) => [toId(row), fullName(row)]));
};

const eventRow = (event) => ({ ...toEntryDto(event), classId: toId(event.class) });

export const getFollowUp = async ({ req, classId = '' }) => {
    const scope = await getGrowthScope(req);
    const classes = await classesFor(req, classId);
    const [waiting, recent, goals, notes] = await Promise.all([
        loadBehaviorEvents({ req, scope, classes, match: { followUpRequired: true, followUpCompletedAt: null }, limit: 100 }),
        loadBehaviorEvents({
            req,
            scope,
            classes,
            match: { incidentDate: { $gte: new Date(Date.now() - PATTERN_DAYS * DAY_MS) }, incidentType: { $ne: 'positive' } },
            limit: 1000
        }),
        loadGoals({ req, scope, classes }),
        PlpEvidence.find({
            school: req.schoolId, teacher: req.user._id, reviewStatus: 'needs_review', class: { $in: classes.map((row) => row.id) }
        })
            .select('note type student class plpRecord traitId createdAt')
            .populate('student', 'firstName lastName')
            .populate('traitId', 'name')
            .sort({ createdAt: -1 })
            .limit(50)
            .lean()
    ]);
    const work = goalWork(goals);
    const names = await namesOf(req.schoolId, work.map((row) => row.studentId));
    return {
        problems: waiting.items.filter((row) => row.student).map(eventRow)
            .sort((a, b) => new Date(a.followUpDate || a.occurredAt) - new Date(b.followUpDate || b.occurredAt)),
        patterns: findPatterns(recent.items.filter((row) => row.student).map(eventRow)),
        work: work.filter((row) => names.has(row.studentId)).slice(0, 200)
            .map((row) => ({ ...row, studentName: names.get(row.studentId) })),
        notes: notes.filter((row) => row.student).map((row) => ({
            id: toId(row),
            text: row.note,
            type: row.type,
            at: row.createdAt,
            classId: toId(row.class),
            trait: row.traitId ? { id: toId(row.traitId), name: row.traitId.name } : null,
            student: { id: toId(row.student), name: fullName(row.student) }
        }))
    };
};

/** One next step for each student: the most urgent thing first. */
export const nextStepOf = ({ work = [], problems = [], goals = [], noteCount = 0, classroom }) => {
    if (problems.length > 0) {
        const dates = problems.map((row) => row.followUpDate).filter(Boolean).sort((a, b) => new Date(a) - new Date(b));
        return { key: 'problem', at: dates[0] || null };
    }
    if (work.length > 0) return { key: work[0].step, at: work[0].at, goalId: work[0].goalId };
    const hasKind = (kind) => goals.some((goal) => goal.kind === kind);
    if (classroom.level === 'full' && !hasKind('character')) return { key: noteCount === 0 ? 'first_note' : 'add_character' };
    if (!hasKind('academic')) return { key: 'add_academic' };
    return { key: 'none' };
};

const goalLine = (goals, kind) => {
    const goal = goals.find((row) => row.kind === kind);
    return goal ? { id: goal.id, title: goal.title, done: goal.tasksDone, total: goal.tasks.length } : null;
};

const countKinds = (notes) => notes.reduce((counts, note) => (
    { ...counts, [note.kind]: counts[note.kind] + 1 }
), { positive: 0, observation: 0, reflection: 0, problem: 0 });

export const getClassTable = async ({ req, classId }) => {
    const { scope, classroom } = await requireClass(req, classId);
    const [students, notes, goals, waiting] = await Promise.all([
        classStudents(req, classId),
        listNotes({ req, classId, since: startOfMonth(), limit: 300 }),
        loadGoals({ req, scope, classes: [classroom] }),
        loadBehaviorEvents({ req, scope, classes: [classroom], match: { followUpRequired: true, followUpCompletedAt: null }, limit: 200 })
    ]);
    const work = goalWork(goals);
    return {
        classroom,
        students: students.map((row) => {
            const id = toId(row);
            const own = notes.filter((note) => note.student.id === id);
            const ownGoals = goals.filter((goal) => goal.studentId === id);
            return {
                id,
                name: fullName(row),
                code: row.studentId || '',
                notes: countKinds(own),
                character: goalLine(ownGoals, 'character'),
                academic: goalLine(ownGoals, 'academic'),
                next: nextStepOf({
                    work: work.filter((item) => item.studentId === id),
                    problems: waiting.items.filter((item) => toId(item.student) === id),
                    goals: ownGoals,
                    noteCount: own.length,
                    classroom
                })
            };
        })
    };
};

/** Everything about one student that this person may read. */
export const getStudentPage = async ({ req, studentId }) => {
    const student = await Student.findOne({ _id: studentId, school: req.schoolId })
        .select('firstName lastName studentId currentClass status').lean();
    if (!student) throw growthError(404, 'Student not found.', 'STUDENT_NOT_FOUND');
    const { scope, classroom } = await requireClass(req, toId(student.currentClass));
    const [notes, goals, recent, records] = await Promise.all([
        listNotes({ req, classId: classroom.id, studentId, limit: 200 }),
        loadGoals({ req, scope, classes: [classroom], studentId, statuses: ['active', 'completed', 'carried_forward', 'archived'] }),
        loadBehaviorEvents({
            req,
            scope,
            classes: [classroom],
            studentId,
            match: { incidentDate: { $gte: new Date(Date.now() - PATTERN_DAYS * DAY_MS) }, incidentType: { $ne: 'positive' } },
            limit: 100
        }),
        classroom.level === 'full' ? listStudentRecords({ req, studentId }) : []
    ]);
    const family = notes.filter((note) => note.id.startsWith('note:') && !note.needsCheck && note.visibility === 'family');
    const evidenceFor = (goal) => {
        const ids = new Set(goal.traits.map((trait) => trait.id));
        return notes.filter((note) => note.kind !== 'problem' && ids.has(note.trait?.id) && new Date(note.at) >= new Date(goal.createdAt)).length;
    };
    return {
        student: { id: toId(student), name: fullName(student), code: student.studentId || '' },
        classroom,
        counts: countKinds(notes),
        notes,
        familyNoteIds: family.map((note) => note.noteId),
        records,
        goals: goals.map((goal) => (goal.kind === 'character' ? { ...goal, noteCount: evidenceFor(goal) } : goal)),
        pattern: findPatterns(recent.items.filter((row) => row.student).map(eventRow))[0] || null
    };
};
