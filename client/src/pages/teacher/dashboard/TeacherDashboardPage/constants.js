import {
    HiOutlineBell,
    HiOutlineClipboardList,
    HiOutlineClock,
    HiOutlineDocumentText,
    HiOutlineUsers
} from 'react-icons/hi';

export const TONE_VAR = {
    teal: 'var(--td-teal)',
    blue: 'var(--td-blue)',
    purple: 'var(--td-purple)',
    amber: 'var(--td-amber)',
    pink: 'var(--td-pink)',
    cyan: 'var(--td-cyan)',
    emerald: 'var(--td-emerald)',
    red: 'var(--td-red)'
};

export const SLOT_TONES = ['teal', 'blue', 'purple', 'amber', 'pink', 'cyan'];

export const toneVar = (tone) => TONE_VAR[tone] || TONE_VAR.teal;

const subjectKey = (row) => String(row.subject?._id || row.subject?.name || '');

/** One tone per subject, so the same subject keeps its colour all day and all week. */
export const subjectTones = (rows) => {
    const subjects = [...new Set(rows.map(subjectKey))];
    return (row) => toneVar(SLOT_TONES[Math.max(0, subjects.indexOf(subjectKey(row))) % SLOT_TONES.length]);
};

export const QUICK_ACTIONS = [
    { labelKey: 'quickActions.enterGrades', path: '/portal/grades/entry', icon: HiOutlineClipboardList, tone: 'teal' },
    { labelKey: 'quickActions.lessonPlans', path: '/portal/lessons', icon: HiOutlineDocumentText, tone: 'purple' },
    { labelKey: 'quickActions.myTimetable', path: '/portal/my-timetable', icon: HiOutlineClock, tone: 'blue' },
    { labelKey: 'quickActions.myAttendance', path: '/portal/my-attendance', icon: HiOutlineUsers, tone: 'amber' },
    { labelKey: 'quickActions.newsletters', path: '/portal/newsletters', icon: HiOutlineBell, tone: 'pink' }
];