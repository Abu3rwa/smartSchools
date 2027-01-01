import { fill, reportText } from './plpReportText.js';
import { isFamilyNote } from './plpNoteRules.js';

const OPEN_TASK_STATUSES = ['assigned', 'in_progress', 'submitted_by_student', 'needs_revision'];
const KIND_OF_TYPE = { positive_example: 'positive', observation: 'observation', reflection: 'reflection', incident: 'problem' };
const POSITIVE_EVIDENCE_TYPES = ['observation', 'positive_example', 'reflection'];

const humanize = (value) => {
    const words = String(value || '').replace(/_/g, ' ').trim();
    if (!words) return '—';
    return words.charAt(0).toUpperCase() + words.slice(1).toLowerCase();
};

const label = (words, group, value) => words[group]?.[value] || humanize(value);

const text = (value) => String(value ?? '').trim();

export const formatReportDate = (value, locale = 'en-GB') => {
    if (!value) return '';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat(locale, {
        day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC',
    }).format(date);
};

const personName = (person, fallback) => {
    const name = `${text(person?.firstName)} ${text(person?.lastName)}`.trim();
    return name || fallback;
};

const roundLabel = (record, words) => {
    const cycle = text(record?.cycle?.title) || text(record?.cycle?.cycleCode);
    if (cycle) return cycle;
    const month = Number(record?.month);
    return Number.isInteger(month) && month >= 1 && month <= 12 
        ? new Intl.DateTimeFormat(words.locale, { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2026, month - 1, 1)))
        : words.report.noRound;
};

const practiceLookup = (items) => {
    const byKey = new Map();
    for (const item of Array.isArray(items) ? items : []) {
        const key = `${text(item?.kind)}:${text(item?.targetId)}`;
        if (key !== ':') byKey.set(key, item);
    }
    return byKey;
};

/**
 * Stored links keep a label captured when the teacher confirmed them. A freshly
 * resolved candidate wins when the caller supplies one, so a renamed or deleted
 * practice item cannot be reported from stale text.
 */
const goalPracticeRows = (goal, candidates, words) => (goal.linkedPractice || []).map((link) => {
    const fresh = candidates.get(`${text(link?.kind)}:${text(link?.targetId)}`);
    return {
        kind: label(words, 'practiceKind', link?.kind),
        label: text(fresh?.label) || text(link?.label) || words.report.practice,
        detail: text(fresh?.detail) || text(link?.detail),
        source: words.practiceSource[text(link?.source) === 'ai_suggested' ? 'ai_suggested' : 'teacher'],
    };
});

const taskRow = (task, now, words) => {
    const due = task.dueDate ? new Date(task.dueDate) : null;
    const isOpen = OPEN_TASK_STATUSES.includes(task.status);
    return {
        title: text(task.title) || words.report.task,
        status: label(words, 'taskStatus', task.status),
        isDone: !OPEN_TASK_STATUSES.includes(task.status),
        dueDate: formatReportDate(due, words.locale),
        isOverdue: Boolean(isOpen && due && due < now),
        instructions: text(task.instructions),
        studentNote: [text(task.studentCompletionNote), text(task.studentComment)].filter(Boolean).join('\n'),
        feedback: [text(task.teacherFeedback), text(task.teacherFollowUpAction)].filter(Boolean).join('\n'),
    };
};

const goalRow = (goal, { candidates, tasks, now, words }) => {
    const date = (value) => formatReportDate(value, words.locale);
    const linkedTasks = tasks.filter((task) => String(task.plpGoal?._id || task.plpGoal || '') === String(goal._id));
    return {
        title: text(goal.title) || words.report.goal,
        kind: goal.goalType === 'academic' ? 'academic' : 'character',
        type: label(words, 'goalType', goal.goalType),
        status: label(words, 'goalStatus', goal.status),
        isMet: goal.status === 'completed',
        description: text(goal.description),
        baseline: text(goal.baselineNote),
        successCriteria: text(goal.successCriteria),
        teacherNote: text(goal.teacherProgressNote),
        targetDate: date(goal.targetDate),
        checkInDate: date(goal.checkInDate),
        review: [
            goal.reviewOutcome ? label(words, 'reviewOutcome', goal.reviewOutcome) : '',
            goal.lastReviewedAt ? fill(words.report.reviewed, { date: date(goal.lastReviewedAt) }) : '',
        ].filter(Boolean).join(' · '),
        reviewNote: text(goal.reviewNote),
        milestones: (goal.milestones || []).map((milestone) => ({
            title: text(milestone.title) || words.report.milestone,
            status: label(words, 'milestoneStatus', milestone.status),
            targetDate: date(milestone.targetDate),
        })),
        practice: goalPracticeRows(goal, candidates, words),
        tasks: linkedTasks.map((task) => taskRow(task, now, words)),
    };
};

export const buildPlpReportModel = ({
    record,
    goals = [],
    tasks = [],
    evidence = [],
    school = null,
    traitScores = [],
    practiceItems = [],
    generatedAt = new Date(),
    language = 'en',
} = {}) => {
    const words = reportText(language);
    const names = words.report;
    const now = new Date(generatedAt);
    const candidates = practiceLookup(practiceItems);
    const positiveEvidence = evidence.filter((item) => POSITIVE_EVIDENCE_TYPES.includes(item.type));
    const countsByTrait = positiveEvidence.reduce((counts, item) => {
        const trait = text(item.traitId?.name) || names.noTrait;
        counts.set(trait, (counts.get(trait) || 0) + 1);
        return counts;
    }, new Map());
    const traitTally = [...countsByTrait.entries()]
        .map(([trait, count]) => ({ trait, count }))
        .sort((left, right) => right.count - left.count || left.trait.localeCompare(right.trait));
    const visibleGoals = goals.filter((goal) => goal.status !== 'archived');
    const goalIds = new Set(visibleGoals.map((goal) => String(goal._id)));
    const reportedTasks = tasks.filter((task) => !task.plpGoal || !goalIds.has(String(task.plpGoal?._id || task.plpGoal)));
    const scores = traitScores
        .filter(([, score]) => score !== null && score !== undefined && score !== '')
        .map(([trait, score]) => ({ trait: text(trait) || names.trait, score: Number(score) }))
        .filter((row) => Number.isFinite(row.score));
    const averageScore = scores.length
        ? Math.round((scores.reduce((sum, row) => sum + row.score, 0) / scores.length) * 10) / 10
        : null;
    const className = text(record?.class?.name) || names.classNotSet;
    const grade = text(record?.class?.grade);

    return {
        generatedAt: now,
        language: words.language,
        schoolName: text(school?.name) || names.school,
        reportTitle: words.plan,
        student: {
            name: personName(record?.student, words.student),
            studentId: text(record?.student?.studentId) || '—',
            className,
            grade,
            classLabel: [className, grade && !className.toLowerCase().includes(grade.toLowerCase()) ? fill(words.grade, { value: grade }) : ''].filter(Boolean).join(' · '),
            teacher: personName(record?.teacher, names.teacherNotSet),
        },
        period: {
            academicYear: text(record?.academicYear) || words.notSet,
            round: roundLabel(record, words),
            theme: label(words, 'theme', record?.theme),
            level: label(words, 'level', record?.level),
            status: label(words, 'recordStatus', record?.status),
            awardDecision: text(record?.awardDecision) || 'none',
            award: label(words, 'award', record?.awardDecision || 'none'),
            awardReason: text(record?.awardDecisionReason),
        },
        metrics: [
            { label: names.positive, value: String(positiveEvidence.length) },
            { label: names.traits, value: String(traitTally.length) },
            {
                label: names.goals,
                value: fill(names.goalCount, { total: visibleGoals.length, done: visibleGoals.filter((goal) => goal.status === 'completed').length }),
            },
            {
                label: names.tasks,
                value: fill(names.taskCount, { total: tasks.length, done: tasks.filter((task) => !OPEN_TASK_STATUSES.includes(task.status)).length }),
            },
            { label: names.average, value: averageScore === null ? names.noScores : `${averageScore.toFixed(1)} / 5` },
        ],
        traitTally,
        scores,
        observations: evidence.map((item) => ({
            date: formatReportDate(item.createdAt, words.locale),
            trait: text(item.traitId?.name) || names.noTrait,
            kind: KIND_OF_TYPE[item.type] || 'observation',
            type: label(words, 'evidenceType', item.type),
            readers: words.readers[isFamilyNote(item) && item.reviewStatus !== 'needs_review' ? 'family' : 'staff'],
            note: text(item.note),
            teacher: personName(item.teacher, names.byTeacher),
            needsReview: item.reviewStatus === 'needs_review',
            isPositive: POSITIVE_EVIDENCE_TYPES.includes(item.type),
        })),
        goals: visibleGoals.map((goal) => goalRow(goal, { candidates, tasks, now, words })),
        unassignedTasks: reportedTasks.map((task) => taskRow(task, now, words)),
        counters: {
            overdueTasks: tasks.filter((task) => {
                const due = task.dueDate ? new Date(task.dueDate) : null;
                return OPEN_TASK_STATUSES.includes(task.status) && due && due < now;
            }).length,
            pendingReview: evidence.filter((item) => item.reviewStatus === 'needs_review').length,
            practiceLinks: visibleGoals.reduce((sum, goal) => sum + (goal.linkedPractice || []).length, 0),
        },
    };
};
