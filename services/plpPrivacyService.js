export const toStudentVisibleGoal = (goal) => ({
    _id: goal._id,
    plpRecord: goal.plpRecord,
    goalType: goal.goalType,
    title: goal.title,
    description: goal.description || '',
    successCriteria: goal.successCriteria || '',
    targetDate: goal.targetDate || null,
    checkInDate: goal.checkInDate || null,
    milestones: (goal.milestones || []).map((milestone) => ({
        title: milestone.title,
        targetDate: milestone.targetDate || null,
        status: milestone.status,
        completedAt: milestone.completedAt || null,
    })),
    lastReviewedAt: goal.lastReviewedAt || null,
    reviewOutcome: goal.reviewOutcome || null,
    status: goal.status,
});

export const toStudentVisibleTask = (task) => ({
    _id: task._id,
    plpGoal: task.plpGoal,
    plpRecord: task.plpRecord,
    title: task.title,
    instructions: task.instructions || '',
    dueDate: task.dueDate || null,
    status: task.status,
    studentCompletionNote: task.studentCompletionNote || '',
    studentComment: task.studentComment || '',
    teacherFeedback: task.teacherFeedback || '',
    completedAt: task.completedAt || null,
    assignedByTeacher: task.assignedByTeacher || null,
    work: task.work || null,
    roundClosed: Boolean(task.roundClosed),
    createdAt: task.createdAt,
});

const person = (row) => (row ? { _id: row._id, firstName: row.firstName, lastName: row.lastName } : null);
const trait = (row) => (row ? { _id: row._id, name: row.name, code: row.code, themeCode: row.themeCode } : null);

// What the student's own page may read from a record. Only the fields named here
// leave, so a new staff field on the record stays private by itself.
export const STUDENT_RECORD_FIELDS = 'academicYear month theme cycle class teacher focusTrait level evidenceCount status submittedAt createdAt updatedAt';

export const toStudentVisibleRecord = (record) => ({
    _id: record._id,
    academicYear: record.academicYear,
    month: record.month,
    theme: record.theme,
    cycle: record.cycle
        ? {
            _id: record.cycle._id,
            title: record.cycle.title,
            cycleCode: record.cycle.cycleCode,
            startDate: record.cycle.startDate || null,
            endDate: record.cycle.endDate || null,
            status: record.cycle.status,
        }
        : null,
    class: record.class ? { _id: record.class._id, name: record.class.name, grade: record.class.grade } : null,
    teacher: person(record.teacher),
    focusTrait: trait(record.focusTrait),
    level: record.level,
    evidenceCount: record.evidenceCount || 0,
    status: record.status,
    submittedAt: record.submittedAt || null,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
});

export const STUDENT_NOTE_FIELDS = 'plpRecord traitId type note createdAt';

export const toStudentVisibleNote = (note) => ({
    _id: note._id,
    plpRecord: note.plpRecord,
    traitId: trait(note.traitId),
    type: note.type,
    note: note.note,
    createdAt: note.createdAt,
});

export const toPlpHistoryItem = (record) => ({
    _id: record._id,
    academicYear: record.academicYear,
    month: record.month,
    status: record.status,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    cycle: record.cycle
        ? { _id: record.cycle._id, title: record.cycle.title, cycleCode: record.cycle.cycleCode, status: record.cycle.status }
        : null,
});

export const buildFamilySafeProgressUpdate = ({ student, record, goals = [], tasks = [] }) => ({
    studentName: `${student.firstName || ''} ${student.lastName || ''}`.trim(),
    academicYear: record.academicYear,
    roundTitle: record.cycle?.title || '',
    month: record.month,
    goals: goals.map((goal) => ({
        goalType: goal.goalType || '',
        title: goal.title,
        description: goal.description || '',
        successCriteria: goal.successCriteria || '',
        status: goal.status,
        targetDate: goal.targetDate || null,
        reviewOutcome: goal.reviewOutcome || null,
        // Labels describe the student's own practice work; ids and teacher reasons stay out.
        linkedPractice: (goal.linkedPractice || []).map((link) => ({
            kind: link.kind,
            label: link.label,
            detail: link.detail || '',
        })),
    })),
    nextTasks: tasks
        .filter((task) => !['completed', 'reviewed'].includes(task.status))
        .map((task) => ({
            title: task.title,
            instructions: task.instructions || '',
            dueDate: task.dueDate || null,
            status: task.status,
            teacherFeedback: task.teacherFeedback || '',
        })),
});
