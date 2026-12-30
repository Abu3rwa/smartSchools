import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { HiOutlineMail, HiOutlineQuestionMarkCircle, HiOutlineSwitchHorizontal } from 'react-icons/hi';
import { getGreeting } from '../../utils/teacherDashboardPresentation';

const CountChip = ({ to, icon: Icon, label, count }) => (
    <Link to={to} className="ti-chip">
        <Icon size={16} aria-hidden="true" />
        {label}
        <b>{count}</b>
    </Link>
);

const ClassFilter = ({ options, value, onChange, t }) => (
    <div className="ti-filter" role="group" aria-label={t('filter.label')}>
        {[{ id: '', name: t('filter.all') }, ...options].map((option) => (
            <button
                key={option.id}
                type="button"
                aria-pressed={value === option.id}
                onClick={() => onChange(option.id)}
            >
                <bdi>{option.name}</bdi>
            </button>
        ))}
    </div>
);

const ImprovementHeader = ({
    firstName,
    dateLabel,
    doNextCount,
    inboxCount,
    subRequestsCount,
    classOptions,
    classId,
    onSelectClass,
    onOpenGuide
}) => {
    const { t } = useTranslation('dashboard', { keyPrefix: 'teacherDashboard.improvement' });
    const { t: tDashboard } = useTranslation(['dashboard']);
    const { t: tGuide } = useTranslation('dashboard', { keyPrefix: 'teacherDashboard.improvement.guide' });

    return (
        <header className="ti-header">
            <div className="ti-greeting">
                <h2>{`${getGreeting(tDashboard)}, ${firstName}`}</h2>
                <p>
                    {dateLabel}
                    {doNextCount > 0 && ` · ${t('header.doNext', { count: doNextCount })}`}
                </p>
            </div>
            <div className="ti-header-tools">
                {inboxCount > 0 && (
                    <CountChip to="/portal/inbox" icon={HiOutlineMail} label={t('header.inbox')} count={inboxCount} />
                )}
                {subRequestsCount > 0 && (
                    <CountChip
                        to="/portal/substitutions"
                        icon={HiOutlineSwitchHorizontal}
                        label={t('header.subRequests')}
                        count={subRequestsCount}
                    />
                )}
                {classOptions.length > 1 && (
                    <ClassFilter options={classOptions} value={classId} onChange={onSelectClass} t={t} />
                )}
                <button type="button" className="ti-guide-button" aria-haspopup="dialog" aria-label={tGuide('label')} onClick={onOpenGuide}>
                    <HiOutlineQuestionMarkCircle size={20} aria-hidden="true" />
                    <span>{tGuide('button')}</span>
                </button>
            </div>
        </header>
    );
};

export default ImprovementHeader;
