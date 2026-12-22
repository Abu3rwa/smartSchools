import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { HiOutlineChartBar, HiOutlineChevronDown } from 'react-icons/hi';
import useTeachingAnalytics from '../../hooks/useTeachingAnalytics';
import { QUICK_ACTIONS } from '../../constants';
import TeacherAnalyticsSection from '../TeacherAnalyticsSection';

// Mounted only when opened, so the analytics request waits until it is wanted.
const TeachingLoad = () => {
    const analytics = useTeachingAnalytics();
    return (
        <TeacherAnalyticsSection
            analyticsData={analytics.data}
            analyticsLoading={analytics.loading}
            analyticsError={analytics.error}
            onRetry={analytics.reload}
        />
    );
};

const QuickLinks = () => {
    const { t } = useTranslation('dashboard', { keyPrefix: 'teacherDashboard' });
    const [loadOpen, setLoadOpen] = useState(false);

    return (
        <>
            <nav className="ti-links" aria-label={t('quickActions.title')}>
                {QUICK_ACTIONS.map(({ path, labelKey, icon: Icon }) => (
                    <Link key={path} to={path}>
                        <Icon size={18} aria-hidden="true" />
                        {t(labelKey)}
                    </Link>
                ))}
                <button type="button" aria-expanded={loadOpen} onClick={() => setLoadOpen((open) => !open)}>
                    <HiOutlineChartBar size={18} aria-hidden="true" />
                    {t('analytics.workloadByWeekday')}
                    <HiOutlineChevronDown size={16} aria-hidden="true" className="ti-chevron" />
                </button>
            </nav>
            {loadOpen && <TeachingLoad />}
        </>
    );
};

export default QuickLinks;
