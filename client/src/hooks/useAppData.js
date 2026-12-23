import { useEffect, useRef } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { selectIsAuthenticated, selectUser } from '../store/slices/authSlice';
import { selectCurrentAcademicYear } from '../store/slices/uiSlice';
import { ensureClasses } from '../store/slices/classSlice';
import { ensureSubjects } from '../store/slices/subjectSlice';
import { fetchTeachers } from '../store/slices/teacherSlice';

/**
 * Centralized hook to fetch shared app-wide data (classes, subjects, teachers)
 * once at the layout level instead of redundantly in every page.
 *
 * Call this in MainLayout so all /portal/* pages inherit the data via Redux selectors.
 * Refreshes classes whenever the selected academic year changes.
 *
 * Subjects and teachers are requested once per signed-in account. They used to
 * be requested again whenever the list was empty, so a failed request (or a
 * school with no subjects yet) sent the same request back to back without end.
 * Pages that change subjects or teachers refresh the lists themselves.
 */
const useAppData = () => {
    const dispatch = useDispatch();
    const isAuthenticated = useSelector(selectIsAuthenticated);
    const user = useSelector(selectUser);
    const academicYear = useSelector(selectCurrentAcademicYear);
    const userId = user?._id || user?.id || null;
    const role = user?.role || null;
    const requestedFor = useRef({ subjects: null, teachers: null });

    useEffect(() => {
        if (!isAuthenticated || !userId || role === 'super_admin') return;

        const canFetchClasses = ['admin', 'department_principal', 'teacher'].includes(role);

        if (canFetchClasses) {
            dispatch(ensureClasses(academicYear ? { academicYear } : undefined));
        }
    }, [dispatch, isAuthenticated, userId, role, academicYear]);

    useEffect(() => {
        if (!isAuthenticated || !userId || role === 'super_admin') return;

        const accountKey = `${userId}:${role}`;
        const canFetchSubjects = ['admin', 'department_principal', 'teacher'].includes(role);
        const canFetchTeachers = ['admin', 'department_principal'].includes(role);

        if (canFetchSubjects && requestedFor.current.subjects !== accountKey) {
            requestedFor.current.subjects = accountKey;
            dispatch(ensureSubjects({ limit: 'all' }));
        }

        if (canFetchTeachers && requestedFor.current.teachers !== accountKey) {
            requestedFor.current.teachers = accountKey;
            dispatch(fetchTeachers());
        }
    }, [dispatch, isAuthenticated, userId, role]);
};

export default useAppData;
