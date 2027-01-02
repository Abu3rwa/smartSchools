import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';
import { Drawer, useMediaQuery } from '@mui/material';
import {
    HiOutlineBars3,
    HiOutlineChevronDown,
    HiOutlineHome,
    HiOutlineBookOpen,
    HiOutlineChartBar,
    HiOutlineUsers,
    HiOutlineChatBubbleLeftRight,
    HiOutlineStar,
    HiStar,
    HiOutlineUserCircle,
    HiOutlineBell,
    HiOutlineMagnifyingGlass,
    HiOutlineXMark,
    HiOutlineLockClosed
} from 'react-icons/hi2';
import { selectUser, selectIsImpersonating, selectUserRoles, selectHasMultipleRoles, selectRoleSwitching, switchRole, signOut } from '../../../store/slices/authSlice';
import { selectAppName, selectTheme, setTheme, selectLanguage, setLanguage } from '../../../store/slices/uiSlice';
import { selectSchoolFeatures } from '../../../store/slices/schoolFeaturesSlice';
import AccountMenu from './AccountMenu';
import ShortcutsMenu from './ShortcutsMenu';
import ImpersonationBanner from './ImpersonationBanner';
import { useHeaderShortcuts } from './useHeaderShortcuts';
import useNavAlerts from './useNavAlerts';
import { visibleNavItems, isActiveNavItem } from './navItems';
import { buildTeacherMenus } from './teacherMenus';
import '../Header.css';
import './TeacherNav.css';

const TAB_ICONS = {
    home: HiOutlineHome,
    teach: HiOutlineBookOpen,
    grades: HiOutlineChartBar,
    students: HiOutlineUsers,
    messages: HiOutlineChatBubbleLeftRight,
    shortcuts: HiOutlineStar,
    me: HiOutlineUserCircle
};

const PHONE = '(max-width: 819.98px)';
const COLUMN_WIDTH = 212;

const holdsPath = (tab, pathname) => (
    tab.groups
        ? tab.groups.some((group) => group.items.some((item) => isActiveNavItem(item, pathname)))
        : pathname === tab.home
);

const TeacherNav = () => {
    const navigate = useNavigate();
    const { pathname } = useLocation();
    const { t, i18n } = useTranslation(['layout.header', 'layout.sidebar', 'schoolSettings']);
    const user = useSelector(selectUser);
    const appName = useSelector(selectAppName);
    const schoolFeatures = useSelector(selectSchoolFeatures);
    const isImpersonating = useSelector(selectIsImpersonating);
    const isPhone = useMediaQuery(PHONE);
    const isRtl = i18n.dir() === 'rtl';
    const unreadCount = useNavAlerts(user?.role);

    // What is open belongs to the page it was opened on, so moving closes it.
    const [overlay, setOverlay] = useState({ path: pathname, name: null, start: 0 });
    const open = overlay.path === pathname ? overlay.name : null;
    const show = (name, start = 0) => setOverlay({ path: pathname, name, start });
    const close = () => show(null);

    const [query, setQuery] = useState('');
    const [section, setSection] = useState('home');
    const [accountAnchor, setAccountAnchor] = useState(null);
    const [shortcutsAnchor, setShortcutsAnchor] = useState(null);
    const searchRef = useRef(null);
    const shortcutsRef = useRef(null);
    const accountRef = useRef(null);

    const items = visibleNavItems(user, {
        liveLessonsEnabled: import.meta.env.VITE_LIVE_LESSONS_ENABLED === 'true'
    });
    const { tabs, rest } = useMemo(() => buildTeacherMenus(items), [items]);
    const shortcuts = useHeaderShortcuts({ user, schoolFeatures, locationPathname: pathname });
    const pinnable = new Set(shortcuts.availableShortcuts.map((item) => item.path));
    const isFull = shortcuts.selectedShortcutPaths.length >= shortcuts.maxShortcuts;

    const label = (item) => t(`layout.sidebar:items.${item.labelKey}`);
    const needle = query.trim().toLowerCase();
    const found = needle
        ? items.filter((item) => `${label(item)} ${item.path}`.toLowerCase().includes(needle))
        : [];
    const notificationsItem = items.find((item) => item.path === '/portal/notifications');
    const accountLinks = rest.filter((item) => item.path !== '/portal/settings')
        .map((item) => ({ path: item.path, label: label(item) }));

    // "/" or Ctrl/Cmd+K opens the page search, Escape closes what is open.
    useEffect(() => {
        const handleKeyDown = (event) => {
            if (event.key === 'Escape') {
                setOverlay((current) => ({ ...current, name: null }));
                return;
            }
            const active = document.activeElement;
            const isTyping = active instanceof HTMLInputElement
                || active instanceof HTMLTextAreaElement
                || active?.isContentEditable;
            const shortcut = (event.ctrlKey || event.metaKey)
                ? !event.shiftKey && event.key.toLowerCase() === 'k'
                : !event.altKey && event.key === '/';
            if (!shortcut || isTyping) return;
            event.preventDefault();
            setOverlay({ path: window.location.pathname, name: 'search', start: 0 });
            window.setTimeout(() => searchRef.current?.focus(), 0);
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, []);

    const badge = (count) => count > 0 && <span className="tn-badge">{count}</span>;

    const pageRow = (item) => {
        const isActive = isActiveNavItem(item, pathname);
        const isLocked = item.feature && schoolFeatures?.[item.feature] === false;
        const isPinned = shortcuts.selectedShortcutPaths.includes(item.path);
        return (
            <li key={item.path} className={`tn-row${isActive ? ' active' : ''}`}>
                <Link to={item.path} aria-current={isActive ? 'page' : undefined} onClick={() => { setQuery(''); close(); }}>
                    <item.icon size={20} className="tn-row-icon" />
                    <span>{label(item)}</span>
                    {isLocked && <HiOutlineLockClosed size={14} aria-label={t('layout.sidebar:actions.featureLocked')} />}
                    {item.showsUnread && badge(unreadCount)}
                </Link>
                {pinnable.has(item.path) && (
                    <button
                        type="button"
                        className="tn-pin"
                        aria-pressed={isPinned}
                        aria-label={t(isPinned ? 'layout.header:nav.unpin' : 'layout.header:nav.pin', { page: label(item) })}
                        disabled={!isPinned && isFull}
                        onClick={() => shortcuts.toggleShortcut(item.path)}
                    >
                        {isPinned ? <HiStar size={16} /> : <HiOutlineStar size={16} />}
                    </button>
                )}
            </li>
        );
    };

    const searchBox = (
        <>
            <label className="tn-search">
                <HiOutlineMagnifyingGlass size={18} aria-hidden="true" />
                <input
                    ref={searchRef}
                    type="search"
                    value={query}
                    placeholder={t('layout.header:nav.find')}
                    aria-label={t('layout.header:nav.find')}
                    onChange={(event) => setQuery(event.target.value)}
                    onKeyDown={(event) => {
                        if (event.key === 'Enter' && found[0]) {
                            navigate(found[0].path);
                            setQuery('');
                            close();
                        }
                    }}
                />
                {!isPhone && <kbd aria-hidden="true">/</kbd>}
            </label>
            {needle && (
                <ul className="tn-list tn-results">
                    {found.map(pageRow)}
                    {found.length === 0 && <li className="tn-empty">{t('layout.header:nav.noResults')}</li>}
                </ul>
            )}
        </>
    );

    const bell = notificationsItem && (
        <Link className="tn-icon-btn" to={notificationsItem.path} aria-label={label(notificationsItem)} title={label(notificationsItem)}>
            <HiOutlineBell size={20} aria-hidden="true" />
        </Link>
    );

    const avatar = (
        <button
            ref={accountRef}
            type="button"
            className="tn-avatar"
            aria-label={t('layout.header:actions.userMenu')}
            aria-haspopup="menu"
            aria-expanded={!!accountAnchor}
            onClick={(event) => { close(); setAccountAnchor(event.currentTarget); }}
        >
            {user?.firstName?.charAt(0)}{user?.lastName?.charAt(0)}
        </button>
    );

    const openTab = tabs.find((tab) => tab.key === open && tab.groups);

    return (
        <>
            <ImpersonationBanner />
            <header className={`tn${isImpersonating ? ' header-impersonating' : ''}`}>
                {isPhone && (
                    <button type="button" className="tn-icon-btn" aria-label={t('layout.header:actions.openMenu')} onClick={() => show('drawer')}>
                        <HiOutlineBars3 size={22} aria-hidden="true" />
                    </button>
                )}
                <Link className="tn-brand" to="/portal/dashboard" aria-label={t('layout.header:nav.home')} onClick={close}>
                    <img src="/logo.svg" alt="" width={34} height={34} />
                    <span>{appName}</span>
                </Link>

                {!isPhone && (
                    <nav className="tn-tabs" aria-label={t('layout.header:nav.label')}>
                        {tabs.map((tab) => {
                            const isCurrent = holdsPath(tab, pathname);
                            const name = t(`layout.header:nav.${tab.key}`);
                            const className = `tn-tab${isCurrent ? ' current' : ''}${open === tab.key ? ' open' : ''}`;
                            if (!tab.groups) {
                                return (
                                    <Link key={tab.key} className={className} to={tab.home} aria-current={isCurrent ? 'page' : undefined} onClick={close}>
                                        {name}
                                    </Link>
                                );
                            }
                            return (
                                <button
                                    key={tab.key}
                                    type="button"
                                    className={className}
                                    aria-expanded={open === tab.key}
                                    onClick={(event) => {
                                        if (open === tab.key) {
                                            close();
                                            return;
                                        }
                                        const box = event.currentTarget.getBoundingClientRect();
                                        show(tab.key, isRtl ? window.innerWidth - box.right : box.left);
                                    }}
                                >
                                    {name}
                                    {tab.key === 'messages' && badge(unreadCount)}
                                    <HiOutlineChevronDown size={14} className="tn-chevron" aria-hidden="true" />
                                </button>
                            );
                        })}
                    </nav>
                )}

                <div className="tn-tools">
                    {!isPhone && <div className={`tn-find${open === 'search' ? ' open' : ''}`}>{searchBox}</div>}
                    <button
                        type="button"
                        className="tn-icon-btn tn-find-button"
                        aria-label={t('layout.header:nav.find')}
                        onClick={() => {
                            show(isPhone ? 'drawer' : 'search');
                            window.setTimeout(() => searchRef.current?.focus(), 50);
                        }}
                    >
                        <HiOutlineMagnifyingGlass size={20} aria-hidden="true" />
                    </button>
                    {!isPhone && (
                        <button
                            ref={shortcutsRef}
                            type="button"
                            className="tn-shortcuts"
                            aria-label={t('layout.header:menu.shortcuts')}
                            aria-haspopup="dialog"
                            onClick={(event) => { close(); setShortcutsAnchor(event.currentTarget); }}
                        >
                            <HiOutlineStar size={20} aria-hidden="true" />
                            <span>{t('layout.header:menu.shortcuts')}</span>
                        </button>
                    )}
                    {bell}
                    {avatar}
                </div>

                {openTab && !isPhone && (
                    <div
                        className="tn-panel"
                        style={{
                            '--tn-start': `${overlay.start}px`,
                            '--tn-width': `${openTab.groups.length * COLUMN_WIDTH + 24}px`
                        }}
                    >
                        {openTab.groups.map((group) => (
                            <section key={group.key}>
                                <h2>{t(`layout.header:nav.groups.${group.key}`)}</h2>
                                <ul className="tn-list">{group.items.map(pageRow)}</ul>
                            </section>
                        ))}
                    </div>
                )}
            </header>
            {!isPhone && (openTab || open === 'search' || needle) && (
                <div className="tn-backdrop" onClick={() => { close(); setQuery(''); }} aria-hidden="true" />
            )}

            {isPhone && (
                <PhoneMenu
                    open={open === 'drawer'}
                    onClose={() => { close(); setQuery(''); }}
                    isRtl={isRtl}
                    t={t}
                    tabs={tabs}
                    section={section}
                    onSection={setSection}
                    searchBox={searchBox}
                    searching={Boolean(needle)}
                    pageRow={pageRow}
                    items={items}
                    rest={rest}
                    pinned={shortcuts.selectedShortcuts}
                    unreadCount={unreadCount}
                />
            )}

            <AccountMenu
                anchorEl={accountAnchor}
                open={!!accountAnchor}
                onClose={() => setAccountAnchor(null)}
                isRtl={isRtl}
                isDesktop={!isPhone}
                showAiCredit
                links={accountLinks}
                onOpenShortcuts={() => setShortcutsAnchor(accountRef.current)}
            />
            <ShortcutsMenu
                anchorEl={shortcutsAnchor}
                open={!!shortcutsAnchor}
                onClose={() => setShortcutsAnchor(null)}
                isRtl={isRtl}
                t={t}
                maxShortcuts={shortcuts.maxShortcuts}
                availableShortcuts={shortcuts.availableShortcuts}
                selectedShortcutPaths={shortcuts.selectedShortcutPaths}
                currentShortcutPath={shortcuts.currentShortcutPath}
                canPinCurrentPage={shortcuts.canPinCurrentPage}
                onPinCurrentPage={shortcuts.pinCurrentPage}
                onToggleShortcut={shortcuts.toggleShortcut}
                onReorderShortcuts={shortcuts.reorderShortcuts}
                onNavigate={navigate}
            />
        </>
    );
};

const PhoneSettings = ({ t }) => {
    const dispatch = useDispatch();
    const navigate = useNavigate();
    const user = useSelector(selectUser);
    const roles = useSelector(selectUserRoles);
    const hasMultipleRoles = useSelector(selectHasMultipleRoles);
    const isSwitching = useSelector(selectRoleSwitching);
    const theme = useSelector(selectTheme);
    const language = useSelector(selectLanguage);
    const roleLabel = (role) => t(`schoolSettings:roles.${role}`, { defaultValue: role });

    const choices = (title, options) => (
        <fieldset className="tn-choices">
            <legend>{title}</legend>
            {options.map((option) => (
                <button key={option.key} type="button" aria-pressed={option.selected} disabled={option.disabled} onClick={option.onClick}>
                    {option.label}
                </button>
            ))}
        </fieldset>
    );

    return (
        <>
            {choices(t('layout.header:menu.appearance'), ['light', 'dark'].map((value) => ({
                key: value,
                label: t(`layout.header:menu.${value}`),
                selected: theme === value,
                onClick: () => dispatch(setTheme(value))
            })))}
            {choices(t('layout.header:menu.language'), [['en', 'English'], ['ar', 'العربية']].map(([value, name]) => ({
                key: value,
                label: name,
                selected: language === value,
                onClick: () => dispatch(setLanguage(value))
            })))}
            {hasMultipleRoles && choices(t('layout.header:menu.switchRole'), roles.map((role) => ({
                key: role,
                label: roleLabel(role),
                selected: role === user?.role,
                disabled: isSwitching,
                onClick: () => { if (role !== user?.role) dispatch(switchRole(role)); }
            })))}
            <button type="button" className="tn-signout" onClick={() => { dispatch(signOut()); navigate('/login'); }}>
                {t('layout.header:menu.logout')}
            </button>
        </>
    );
};

const PhoneMenu = ({
    open, onClose, isRtl, t, tabs, section, onSection, searchBox, searching, pageRow, items, rest, pinned, unreadCount
}) => {
    const user = useSelector(selectUser);
    const byPath = new Map(items.map((item) => [item.path, item]));
    const sections = [...tabs.map((tab) => tab.key), 'shortcuts', 'me'];
    const tab = tabs.find((entry) => entry.key === section);

    const list = (rows) => <ul className="tn-list">{rows.map(pageRow)}</ul>;

    const body = () => {
        if (section === 'shortcuts') {
            const rows = pinned.map((entry) => byPath.get(entry.path)).filter(Boolean);
            return rows.length > 0 ? list(rows) : <p className="tn-empty">{t('layout.header:shortcuts.emptyHint')}</p>;
        }
        if (section === 'me') {
            return (
                <>
                    <p className="tn-name">
                        <b>{user?.firstName} {user?.lastName}</b>
                        <span>{t(`schoolSettings:roles.${user?.role}`, { defaultValue: user?.role })}</span>
                    </p>
                    {list(rest)}
                    <PhoneSettings t={t} />
                </>
            );
        }
        if (!tab?.groups) {
            return list(['/portal/dashboard', '/portal/notifications'].map((path) => byPath.get(path)).filter(Boolean));
        }
        return tab.groups.map((group) => (
            <section key={group.key}>
                <h2>{t(`layout.header:nav.groups.${group.key}`)}</h2>
                {list(group.items)}
            </section>
        ));
    };

    return (
        <Drawer
            open={open}
            onClose={onClose}
            anchor={isRtl ? 'right' : 'left'}
            slotProps={{ paper: { className: 'tn-drawer' } }}
        >
            <div className="tn-drawer-top">
                <div className="tn-drawer-search">{searchBox}</div>
                <button type="button" className="tn-icon-btn" aria-label={t('layout.header:nav.close')} onClick={onClose}>
                    <HiOutlineXMark size={22} aria-hidden="true" />
                </button>
            </div>
            {!searching && (
                <div className="tn-drawer-body">
                    <nav className="tn-rail" aria-label={t('layout.header:nav.label')}>
                        {sections.map((key) => {
                            const Icon = TAB_ICONS[key];
                            return (
                                <button key={key} type="button" aria-pressed={section === key} onClick={() => onSection(key)}>
                                    <Icon size={22} aria-hidden="true" />
                                    <span>{t(`layout.header:nav.${key}`)}</span>
                                    {key === 'messages' && unreadCount > 0 && <span className="tn-badge">{unreadCount}</span>}
                                </button>
                            );
                        })}
                    </nav>
                    <div className="tn-pages">{body()}</div>
                </div>
            )}
        </Drawer>
    );
};

export default TeacherNav;
