/** The part of the dashboard that "Learn and practice" opens. */
export const LEARN_HASH = '#learn';

/** The student's four links. `under` lists the other pages that belong to a link. */
export const STUDENT_LINKS = [
    { key: 'home', to: '/portal/dashboard', under: [] },
    { key: 'work', to: '/portal/my-assignments', under: ['/portal/practice'] },
    {
        key: 'progress',
        to: '/portal/my-skills',
        under: ['/portal/my-grades', '/portal/grades', '/portal/my-results', '/portal/student-attendance'],
    },
    {
        key: 'learn',
        to: `/portal/dashboard${LEARN_HASH}`,
        under: [
            '/portal/reading', '/portal/writing', '/portal/spelling', '/portal/vocabulary',
            '/portal/map-test-prep', '/portal/skillpath', '/portal/games', '/portal/tutor',
            '/portal/plp', '/portal/live-lessons',
        ],
    },
];

const isAt = (pathname, path) => pathname === path || pathname.startsWith(`${path}/`);

/** The key of the link the current page belongs to, or null (settings, for example). */
export const currentStudentLink = ({ pathname, hash = '' }) => {
    if (isAt(pathname, '/portal/dashboard')) return hash === LEARN_HASH ? 'learn' : 'home';
    return STUDENT_LINKS.find(({ key, to, under }) => (
        key !== 'learn' && isAt(pathname, to)
    ) || under.some((path) => isAt(pathname, path)))?.key || null;
};
