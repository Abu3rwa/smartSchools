import { lazy, Suspense } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { selectUser } from '../../store/slices/authSlice';
import PageSkeleton from '../../components/skeleton/PageSkeleton';
import { newAddress } from '../studentGrowth/utils/growthRules';

const StudentPlpPage = lazy(() => import('../student/plp/StudentPlpPage/StudentPlpPage'));

/** Students have their own PLP page. Staff do this work in Student growth. */
export default function PlpHubPage() {
    const user = useSelector(selectUser);
    const { search } = useLocation();
    if (user?.role !== 'student') return <Navigate to={newAddress('plp', search)} replace />;
    return <Suspense fallback={<PageSkeleton />}><StudentPlpPage /></Suspense>;
}
