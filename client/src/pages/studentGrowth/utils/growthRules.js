// Small rules of the Student growth page, kept free of React so they can be tested.

export const GROWTH_PATH = '/portal/student-growth';
export const KINDS = ['positive', 'observation', 'reflection', 'problem'];
export const FIRST_CATEGORIES = ['disruptive', 'disrespectful', 'tardiness', 'technology_misuse', 'bullying'];
export const MORE_CATEGORIES = ['truancy', 'academic_dishonesty', 'dress_code', 'other'];
export const SEVERITIES = ['minor', 'moderate', 'serious'];
export const FIRST_PLACES = 5;
const DAY_MS = 24 * 60 * 60 * 1000;

const OLD_TABS = {
    awards: 'tab=awards',
    supervisor: 'tab=students&view=teachers',
    config: 'tab=settings&part=traits',
    assignments: 'tab=settings&part=supervisors',
    classboard: 'tab=students'
};

/** Where an address from before the pages were joined opens now. */
export const newAddress = (oldPath, search = '') => {
    if (oldPath === 'logger') return `${GROWTH_PATH}?tab=write`;
    if (oldPath === 'behavior') return `${GROWTH_PATH}?tab=follow-up`;
    const tab = new URLSearchParams(search).get('tab');
    return `${GROWTH_PATH}?${OLD_TABS[tab] || OLD_TABS.classboard}`;
};

export const tabsFor = (scope) => [
    ...(scope?.canWritePlp || scope?.canManageBehavior ? ['write'] : []),
    'follow-up', 'students', 'awards',
    ...(scope?.isAdmin ? ['settings'] : [])
];

/** Falls back to the first tab when the address names one this person cannot open. */
export const openTab = (scope, asked) => {
    const tabs = tabsFor(scope);
    return tabs.includes(asked) ? asked : tabs[0];
};

export const classLabel = (row) => {
    if (!row) return '';
    const name = String(row.name || '').trim();
    const section = String(row.section || '').trim();
    return section && !name.toLowerCase().includes(section.toLowerCase()) ? `${name} ${section}`.trim() : name;
};

/** The class name kept in one piece, so "5-Z" does not turn around in Arabic. */
export const classText = (row) => `\u2068${classLabel(row)}\u2069`;

export const initials = (name) => String(name || '').trim().split(/\s+/).filter(Boolean)
    .slice(0, 2).map((part) => [...part][0]).join('').toUpperCase();

export const newKey = () => (globalThis.crypto?.randomUUID?.()
    || `k-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 14)}-${Math.random().toString(36).slice(2, 8)}`);

/** Only good news goes to the family by itself. A problem never does. */
export const defaultVisibility = (kind) => (kind === 'positive' ? 'family' : 'staff');

/**
 * Whether this kind of note can be written for the class right now. A problem
 * follows Behavior's rule (any time); other notes keep the PLP rule (the
 * homeroom class, or the lesson that is running).
 */
export const canWriteKind = ({ scope, classroom, kind, openLessons = [] }) => {
    if (!scope || !classroom) return false;
    if (kind === 'problem' && scope.behaviorEnabled) return true;
    if (!scope.canWritePlp) return false;
    if (scope.isAdmin || classroom.level === 'full') return true;
    return openLessons.some((row) => row._id === classroom.id && row.canCapture);
};

/** What is still missing before the note can be saved, or null. */
export const missingPart = ({ text, studentIds, kind, problem }) => {
    const noText = !String(text || '').trim();
    if (kind !== 'problem' && noText) return 'text';
    if (!studentIds.length) return 'student';
    if (kind !== 'problem') return null;
    if (!problem.category) return 'category';
    return noText && problem.severity === 'serious' ? 'text' : null;
};

/** The end of the chosen day, so "due today" is not late in the morning. */
export const endOfDay = (day) => {
    const [year, month, date] = String(day || '').split('-').map(Number);
    return year && month && date ? new Date(year, month - 1, date, 23, 59).toISOString() : null;
};

export const dayInput = (date) => {
    const pad = (value) => String(value).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

export const daysFromNow = (days, now = Date.now()) => dayInput(new Date(now + days * DAY_MS));

/** 'late' | 'today' | 'later' | null for a date that something is due. */
export const dueState = (value, now = new Date()) => {
    if (!value) return null;
    const due = dayInput(new Date(value));
    const today = dayInput(now);
    if (due === today) return 'today';
    return due < today ? 'late' : 'later';
};

export const canEditGoal = (scope, classroom, goal) => Boolean(scope?.canWritePlp)
    && goal.recordStatus === 'in_progress'
    && (classroom?.level === 'full' || (classroom?.level === 'subject' && goal.kind === 'academic'
        && classroom.subjects.some((row) => row.id === goal.subject?.id)));

/** The word on a task, as the teacher sees it. */
export const taskState = (task) => {
    if (task.done) return 'done';
    if (task.status === 'submitted_by_student') return 'sent';
    if (task.status === 'needs_revision') return 'again';
    return task.late ? 'late' : 'todo';
};

/** A student's notes and finished goal tasks in one list, newest first. */
export const timeline = (notes, goals, filter, familyNoteIds = []) => {
    const family = new Set(familyNoteIds);
    const rows = notes
        .filter((note) => filter === 'all' || (filter === 'family' ? family.has(note.noteId) : note.kind === filter))
        .map((note) => ({ type: 'note', id: note.id, at: note.at, note }));
    if (filter === 'all') {
        for (const goal of goals) {
            for (const task of goal.tasks) {
                if (task.done) rows.push({ type: 'task', id: `task:${task.id}`, at: task.updatedAt, task, goal });
            }
        }
    }
    return rows.sort((a, b) => new Date(b.at) - new Date(a.at));
};

const SCHOOL_YEAR_START = 9;
/** This month's traits first, then school-year order, then traits with no month. */
export const sortTraits = (traits, now = new Date()) => {
    const month = now.getMonth() + 1;
    const place = (trait) => {
        if (trait.month === month) return -1;
        return trait.month ? (trait.month - SCHOOL_YEAR_START + 12) % 12 : 12;
    };
    return [...traits].sort((a, b) => place(a) - place(b) || String(a.name).localeCompare(String(b.name)));
};
export const isFocusTrait = (trait, now = new Date()) => trait.month === now.getMonth() + 1;

/** Tasks a teacher can start from. They can change every word. */
export const firstTasks = (skill, t) => [
    ...(skill.practiceQuestions > 0 ? [t('goalTasks.practice', { count: Math.min(10, skill.practiceQuestions), skill: skill.name })] : []),
    t('goalTasks.tell'),
    t('goalTasks.fix')
];
