import { lazy } from 'react';
import { useSelector } from 'react-redux';
import { selectUser } from '../../../store/slices/authSlice';
// Other pages reuse some of these styles, so they load for every role.
import './DashboardPage.css';

// Each role downloads only its own dashboard. MainLayout shows the loading state.
const StudentDashboardPage = lazy(() => import('../../student/dashboard/StudentDashboardPage'));
const TeacherDashboardPage = lazy(() => import('../../teacher/dashboard/TeacherDashboardPage'));
const ParentDashboardPage = lazy(() => import('../../ParentDashboardPage'));
const SchoolAdminDashboard = lazy(() => import('../../admin/dashboard/SchoolAdminDashboard'));
const FallbackDashboard = lazy(() => import('./FallbackDashboard'));

const DashboardPage = () => {
    const user = useSelector(selectUser);

    if (user?.role === 'student') {
        return <StudentDashboardPage />;
    }
    if (user?.role === 'teacher') {
        return <TeacherDashboardPage />;
    }
    if (user?.role === 'parent') {
        return <ParentDashboardPage />;
    }
    if (user?.role === 'admin' || user?.role === 'department_principal') {
        return <SchoolAdminDashboard />;
    }

    return <FallbackDashboard />;
};

export default DashboardPage;
