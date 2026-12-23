import { Link } from 'react-router-dom';
import { HiOutlineClipboardList } from 'react-icons/hi';
import { useTranslation } from 'react-i18next';
import { academicExcellenceLink } from '../../../teacher/dashboard/TeacherDashboardPage/utils/improvementModel';
import { formatAssignmentDate } from '../utils/assignmentListPresentation';

/** Practice and quick checks sent from support. They are managed in their support round. */
const SupportWorkList = ({ items, hiddenCount, loading, error, onRetry, onShowAllMonths }) => {
    const { t, i18n } = useTranslation(['assignments']);
    const date = (value) => formatAssignmentDate(value, i18n.language);

    if (loading) {
        return <p className="assignments-support__note" role="status">{t('assignments:support.loading')}</p>;
    }
    if (error) {
        return (
            <div className="assignments-support__note" role="alert">
                <p>{t('assignments:support.loadFailed')}</p>
                <button type="button" className="btn btn-secondary" onClick={onRetry}>
                    {t('assignments:support.retry')}
                </button>
            </div>
        );
    }
    if (items.length === 0) {
        return (
            <div className="assignments-empty">
                <span className="assignments-empty__icon" aria-hidden="true"><HiOutlineClipboardList /></span>
                <h3>{t('assignments:support.emptyTitle')}</h3>
                <p>{hiddenCount > 0
                    ? t('assignments:support.otherMonths', { count: hiddenCount })
                    : t('assignments:support.emptyText')}</p>
                {hiddenCount > 0 && (
                    <button type="button" className="btn btn-secondary" onClick={onShowAllMonths}>
                        {t('assignments:support.showAll')}
                    </button>
                )}
            </div>
        );
    }

    return (
        <ul className="assignments-support">
            {items.map((item) => (
                <li key={item.id} className="assignments-support__row">
                    <div className="assignments-support__main">
                        <div className="assignments-row-title"><bdi>{item.title}</bdi></div>
                        <div className="assignments-row-meta">
                            <span className="assignments-type-chip">{t('assignments:support.label')}</span>
                            <span>{t(`assignments:support.kind.${item.kind}`)}</span>
                            <span>{item.className}</span>
                            <span>{item.subjectName}</span>
                        </div>
                    </div>
                    <div className="assignments-support__facts">
                        <span>{t('assignments:support.done', { done: item.doneCount, total: item.studentCount })}</span>
                        <span className="assignments-support__date">
                            {item.dueDate
                                ? t('assignments:support.due', { date: date(item.dueDate) })
                                : t('assignments:support.sent', { date: date(item.sentAt) })}
                        </span>
                    </div>
                    <Link
                        className="assignments-support__open"
                        to={academicExcellenceLink({ entry: item, standardId: item.standardId })}
                        aria-label={t('assignments:support.openFor', { title: item.title })}
                    >
                        {t('assignments:support.open')}
                    </Link>
                </li>
            ))}
        </ul>
    );
};

export default SupportWorkList;
