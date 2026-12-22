import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
    NavUsers,
    NavClasses,
    NavIdCard,
    NavCheckCircle,
} from '../../../../../components/icons/navIcons';

const STAT_ICONS = {
    students: NavUsers,
    classes: NavClasses,
    teachers: NavIdCard,
    attendance: NavCheckCircle,
};

/**
 * Four headline metrics, one card each. Cards with a destination render as
 * links; the rest stay plain.
 */
export default function AdminKpiStrip({ stats }) {
    const { t } = useTranslation(['adminDashboard']);

    return (
        <section className="admin-kpi-strip" aria-label={t('adminDashboard:metrics.label')}>
            {stats.map((stat) => {
                const StatIcon = STAT_ICONS[stat.key];
                const content = (
                    <>
                        <span className={`admin-kpi-icon is-${stat.key}`}>
                            <StatIcon size={22} />
                        </span>
                        <span className="admin-kpi-label">{stat.label}</span>
                        <span className="admin-kpi-value">{stat.value}</span>
                        <span className="admin-kpi-meta">{stat.meta}</span>
                    </>
                );
                return stat.to ? (
                    <Link className="admin-kpi admin-kpi--linked" key={stat.key} to={stat.to}>
                        {content}
                    </Link>
                ) : (
                    <div className="admin-kpi" key={stat.key}>
                        {content}
                    </div>
                );
            })}
        </section>
    );
}
