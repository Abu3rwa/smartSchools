import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';
import { HiOutlineChevronDown } from 'react-icons/hi';
import { selectHasMultipleRoles, selectIsImpersonating, selectUser } from '../../../store/slices/authSlice';
import { selectAppName } from '../../../store/slices/uiSlice';
import AccountMenu from './AccountMenu';
import ImpersonationBanner from './ImpersonationBanner';
import { STUDENT_LINKS, currentStudentLink } from './studentNav';
import './StudentHeader.css';

const toTop = () => window.scrollTo({ top: 0, behavior: 'instant' });

/** The student's header: the way home, four links and the account menu. */
const StudentHeader = () => {
    const { t, i18n } = useTranslation(['layout.header', 'schoolSettings']);
    const location = useLocation();
    const user = useSelector(selectUser);
    const appName = useSelector(selectAppName);
    const hasMultipleRoles = useSelector(selectHasMultipleRoles);
    const isImpersonating = useSelector(selectIsImpersonating);
    const [menuAnchor, setMenuAnchor] = useState(null);
    const current = currentStudentLink(location);

    return (
        <>
            <ImpersonationBanner />
            <header className={`student-header${isImpersonating ? ' header-impersonating' : ''}`}>
                <Link className="student-header-brand" to="/portal/dashboard" onClick={toTop}>
                    <svg width="34" height="34" viewBox="0 0 34 34" aria-hidden="true">
                        <circle cx="17" cy="17" r="17" fill="#0e5a72" />
                        <path d="M7 21c4-4 7-4 10 0 3-4 6-4 10 0v4H7z" fill="#ffffff" />
                        <circle cx="17" cy="12" r="4.5" fill="#ffd25e" />
                    </svg>
                    <span dir="auto">{appName}</span>
                </Link>

                <nav className="student-header-nav" aria-label={t('layout.header:student.label')}>
                    {STUDENT_LINKS.map(({ key, to }) => (
                        <Link key={key} to={to} onClick={toTop} aria-current={key === current ? 'page' : undefined}>
                            {t(`layout.header:student.${key}`)}
                        </Link>
                    ))}
                </nav>

                <button
                    type="button"
                    className="student-header-account"
                    onClick={(event) => setMenuAnchor(event.currentTarget)}
                    aria-label={t('layout.header:actions.userMenu')}
                    aria-haspopup="menu"
                    aria-expanded={Boolean(menuAnchor)}
                >
                    <span className="student-header-avatar" aria-hidden="true">
                        {user?.firstName?.charAt(0)}{user?.lastName?.charAt(0)}
                    </span>
                    <span className="student-header-name">
                        <bdi>{user?.firstName} {user?.lastName}</bdi>
                        {hasMultipleRoles ? <small>{t(`schoolSettings:roles.${user?.role}`)}</small> : null}
                    </span>
                    <HiOutlineChevronDown size={16} aria-hidden="true" />
                </button>
                <AccountMenu
                    anchorEl={menuAnchor}
                    open={Boolean(menuAnchor)}
                    onClose={() => setMenuAnchor(null)}
                    isRtl={i18n.dir() === 'rtl'}
                />
            </header>
        </>
    );
};

export default StudentHeader;
