import { useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';
import {
    HiOutlineAcademicCap,
    HiOutlineCalendar,
    HiOutlineClipboardList,
    HiOutlineTrendingUp
} from 'react-icons/hi';
import { selectUser } from '../../../../../store/slices/authSlice';
import { fetchSubPendingCountThunk, selectPendingCount } from '../../../../../store/slices/substitutionsSlice';
import { fetchMyClasses, selectMyClasses } from '../../../../../store/slices/teacherSlice';
import DashboardHero from './DashboardHero';
import KpiRow from './KpiRow';
import TodayScheduleCard from './TodayScheduleCard';
import SubRequestsCard from './SubRequestsCard';
import AtRiskCard from './AtRiskCard';
import QuickActionsCard from './QuickActionsCard';
import TeacherAnalyticsSection from './TeacherAnalyticsSection';
import useTeachingAnalytics from '../hooks/useTeachingAnalytics';
import useTimetable from '../hooks/useTimetable';
import useInboxAttention from '../hooks/useInboxAttention';
import useNowMinutes from '../hooks/useNowMinutes';
import { QUICK_ACTIONS } from '../constants';
import { buildClassChips, getNextClass, getTodayLabel } from '../utils/teacherDashboardPresentation';

const ClassicDashboard = () => {
    const { t, i18n } = useTranslation(['dashboard']);
    const dispatch = useDispatch();
    const user = useSelector(selectUser);
    const pendingCount = useSelector(selectPendingCount);
    const myClasses = useSelector(selectMyClasses);
    const inboxCount = useInboxAttention();
    const nowMinutes = useNowMinutes();

    const timetable = useTimetable();
    const analytics = useTeachingAnalytics();
    const { todaySchedule } = timetable;

    useEffect(() => {
        dispatch(fetchMyClasses());
        dispatch(fetchSubPendingCountThunk());
    }, [dispatch]);

    const locale = i18n.resolvedLanguage || i18n.language;
    const firstName = user?.firstName ?? t('dashboard:teacherDashboard.fallbacks.teacherName');
    const pendingSubsCount = pendingCount?.count ?? 0;
    const summary = analytics.data?.summary;
    const analyticsReady = !analytics.loading && !analytics.error;
    const timetableReady = !timetable.loading && !timetable.error;
    const average = analyticsReady ? Math.round(Number(summary?.avgClassPerformance) || 0) : null;

    const kpis = [
        {
            tone: 'teal',
            icon: HiOutlineCalendar,
            value: timetableReady ? todaySchedule.length : '—',
            label: t('dashboard:teacherDashboard.summary.classesToday')
        },
        {
            tone: pendingSubsCount > 0 ? 'amber' : 'emerald',
            icon: HiOutlineClipboardList,
            value: pendingCount?.loading ? '—' : pendingSubsCount,
            label: t('dashboard:teacherDashboard.summary.pendingSubRequests')
        },
        {
            tone: 'blue',
            icon: HiOutlineAcademicCap,
            value: analyticsReady ? summary?.activeClasses ?? 0 : '—',
            label: t('dashboard:teacherDashboard.analytics.summary.activeClasses')
        },
        {
            tone: 'emerald',
            icon: HiOutlineTrendingUp,
            value: average === null ? '—' : `${average}%`,
            label: t('dashboard:teacherDashboard.analytics.summary.avgClassPerformance'),
            percent: average ?? 0
        }
    ];

    return (
        <div className="tdash">
            <DashboardHero
                firstName={firstName}
                dateLabel={getTodayLabel(locale)}
                classChips={buildClassChips(myClasses)}
                inboxCount={inboxCount}
                loading={timetable.loading}
                error={timetable.error}
                hasClasses={todaySchedule.length > 0}
                next={getNextClass(todaySchedule, nowMinutes)}
                locale={locale}
            />

            <KpiRow items={kpis} />

            <div className="td-grid">
                <TodayScheduleCard
                    todaySchedule={todaySchedule}
                    weekSchedule={timetable.weekSchedule}
                    timetableLoading={timetable.loading}
                    timetableError={timetable.error}
                    nowMinutes={nowMinutes}
                    onRetry={timetable.reload}
                />
                <div className="td-aside">
                    <SubRequestsCard pendingCount={pendingCount} pendingSubsCount={pendingSubsCount} />
                    <AtRiskCard
                        students={analytics.data?.atRiskStudents || []}
                        loading={analytics.loading}
                        error={analytics.error}
                    />
                </div>
            </div>

            <QuickActionsCard actions={QUICK_ACTIONS} />

            <TeacherAnalyticsSection
                analyticsData={analytics.data}
                analyticsLoading={analytics.loading}
                analyticsError={analytics.error}
                onRetry={analytics.reload}
            />
        </div>
    );
};

export default ClassicDashboard;
