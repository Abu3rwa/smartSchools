/** How the teacher's pages are grouped in the top bar and the phone menu. */
const p = (path) => `/portal/${path}`;

export const TEACHER_TABS = [
    { key: 'home', home: p('dashboard') },
    {
        key: 'teach',
        groups: [
            { key: 'plan', paths: ['lessons', 'curriculum', 'timetable'].map(p) },
            { key: 'inClass', paths: ['live-lessons', 'assignments', 'skillpath-studio', 'games-teacher'].map(p) },
            { key: 'readingWriting', paths: ['reading/texts', 'writing/assignments', 'writing/analysis', 'spelling', 'vocabulary'].map(p) }
        ]
    },
    {
        key: 'grades',
        groups: [
            { key: 'gradesLevels', paths: ['grades/entry', 'gradebook', 'standards', 'teacher-academic-excellence'].map(p) },
            { key: 'tests', paths: ['grammar-assessments', 'map-test-prep'].map(p) }
        ]
    },
    {
        key: 'students',
        groups: [
            { key: 'myClasses', paths: ['classes', 'students', 'student-grouping'].map(p) },
            { key: 'helpGrowth', paths: ['support', 'student-growth', 'tutor/students'].map(p) }
        ]
    },
    {
        key: 'messages',
        groups: [{ key: 'readSend', paths: ['messages', 'inbox', 'email-composer', 'newsletters'].map(p) }]
    }
];

// Reached from the logo, the bell and the account menu instead of a tab.
const OUTSIDE_TABS = [p('dashboard'), p('notifications')];

/**
 * The tabs with only the pages this teacher may open, and every remaining page
 * under `rest`, so that no page is ever left without a way to reach it.
 */
export const buildTeacherMenus = (items) => {
    const byPath = new Map(items.map((item) => [item.path, item]));
    const used = new Set(OUTSIDE_TABS);

    const tabs = TEACHER_TABS.map((tab) => {
        if (!tab.groups) return tab;
        const groups = tab.groups
            .map((group) => ({
                key: group.key,
                items: group.paths.map((path) => byPath.get(path)).filter(Boolean)
            }))
            .filter((group) => group.items.length > 0);
        groups.forEach((group) => group.items.forEach((item) => used.add(item.path)));
        return { key: tab.key, groups };
    }).filter((tab) => !tab.groups || tab.groups.length > 0);

    return { tabs, rest: items.filter((item) => !used.has(item.path)) };
};
