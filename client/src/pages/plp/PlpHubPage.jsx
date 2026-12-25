import { lazy, Suspense, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { selectUser } from '../../store/slices/authSlice';
import PageSkeleton from '../../components/skeleton/PageSkeleton';
import './PLP.css';

// Each tab loads when it is opened, so students do not download the staff tabs.
const PlpTeacherClassboardPage = lazy(() => import('./PlpTeacherClassboardPage'));
const PlpAwardsPage = lazy(() => import('./PlpAwardsPage'));
const PlpSupervisorDashboard = lazy(() => import('./PlpSupervisorDashboard'));
const PlpAdminConfigPage = lazy(() => import('./PlpAdminConfigPage'));
const PlpSupervisorAssignmentsPage = lazy(() => import('./PlpSupervisorAssignmentsPage'));
const StudentPlpPage = lazy(() => import('../student/plp/StudentPlpPage/StudentPlpPage'));

const TAB_DEFINITIONS = [
    { id: 'classboard', label: 'Character', roles: ['admin', 'teacher', 'department_principal'], component: PlpTeacherClassboardPage },
    { id: 'awards', label: 'Monthly Awards', roles: ['admin', 'teacher'], component: PlpAwardsPage },
    { id: 'supervisor', label: 'Supervisor View', roles: ['admin', 'department_principal'], component: PlpSupervisorDashboard },
    { id: 'config', label: 'PLP Config', roles: ['admin'], component: PlpAdminConfigPage },
    { id: 'assignments', label: 'Supervisor Assignments', roles: ['admin'], component: PlpSupervisorAssignmentsPage },
];

export default function PlpHubPage() {
    const [searchParams, setSearchParams] = useSearchParams();
    const user = useSelector(selectUser);
    const availableTabs = useMemo(
        () => TAB_DEFINITIONS.filter((tab) => tab.roles.includes(user?.role)),
        [user?.role]
    );
    const requestedTab = searchParams.get('tab');
    const activeTab = availableTabs.find((tab) => tab.id === requestedTab) || availableTabs[0];
    const ActivePage = activeTab?.component;

    const selectTab = (tabId) => {
        setSearchParams({ tab: tabId });
    };

    // Students have their own page, with their own tabs.
    if (user?.role === 'student') {
        return <Suspense fallback={<PageSkeleton />}><StudentPlpPage /></Suspense>;
    }

    if (!ActivePage) {
        return <div className="plp-empty">You do not have access to PLP.</div>;
    }

    return (
        <div className="plp-hub">
            <header className="plp-hub-header">
                <div>
                    <p className="plp-hub-eyebrow">Character Development</p>
                    <h1>Personal Learning Portfolio</h1>
                    <p className="plp-hub-subtitle">Track character growth, evidence, goals, and student support in one place.</p>
                </div>
            </header>
            <nav className="plp-hub-tabs" aria-label="PLP sections">
                {availableTabs.map((tab) => (
                    <button
                        key={tab.id}
                        type="button"
                        className={`plp-hub-tab ${activeTab.id === tab.id ? 'is-active' : ''}`}
                        onClick={() => selectTab(tab.id)}
                        aria-current={activeTab.id === tab.id ? 'page' : undefined}
                    >
                        {tab.label}
                    </button>
                ))}
            </nav>
            <main className="plp-hub-content">
                {/* The key shows the loading state at once when the tab changes. */}
                <Suspense key={activeTab.id} fallback={<PageSkeleton />}>
                    <ActivePage />
                </Suspense>
            </main>
        </div>
    );
}
