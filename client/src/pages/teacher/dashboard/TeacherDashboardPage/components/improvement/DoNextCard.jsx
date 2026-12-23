import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { HiOutlineCheckCircle, HiOutlineFlag, HiOutlineLightBulb } from 'react-icons/hi';
import CardLink from '../CardLink';
import SectionCard from '../SectionCard';
import { academicExcellenceLink } from '../../utils/improvementModel';
import { EmptyNote } from './StatusBlocks';

const TEACH_FIRST = 'whole_class';

/** How much of the class is still to reach, in the same space for any class size. */
const Progress = ({ item, t }) => {
    const assessed = Math.max(item.assessed, item.notYet);
    const label = t('notYetOf', { count: item.notYet, assessed });
    return (
        <span className="ti-progress" role="img" aria-label={label}>
            <span className="ti-progress-bar">
                <i style={{ width: `${assessed > 0 ? (item.notYet / assessed) * 100 : 0}%` }} />
            </span>
            {label}
        </span>
    );
};

const itemNotes = (item, t) => [
    item.assessOthersFirst && t('assessOthers', item.assessOthersFirst),
    item.oldDays > 0 && t('oldResult', { count: item.oldDays }),
    item.again && t('again', { count: item.notYet }),
    item.plan && (item.plan === item.decision ? t('planSaved') : t('otherPlanSaved', { plan: t(`decisions.${item.plan}`) }))
].filter(Boolean);

const reasonText = (question, t) => {
    if (!question) return '';
    if (question.commonWrongAnswer) return t('commonWrongAnswer', { answer: question.commonWrongAnswer });
    return t('missedQuestion', { question: question.text });
};

const ResponseButtons = ({ item, isFirst, onRespond, t }) => {
    const main = `ti-btn ${isFirst ? 'primary' : 'outline'}`;
    // Practice belongs to a unit, so a class without one still opens its results.
    if (!item.entry.unitKey) {
        return (
            <Link className={main} to={academicExcellenceLink({ entry: item.entry, standardId: item.standardId })}>
                {t(`actions.${item.decision}`)}
            </Link>
        );
    }
    const kinds = item.decision === TEACH_FIRST ? ['teach', 'practice'] : ['practice', 'teach'];
    return (
        <div className="ti-next-actions">
            {kinds.map((kind, index) => (
                <button
                    key={kind}
                    type="button"
                    className={index === 0 ? main : 'ti-btn outline'}
                    aria-label={`${t(`respond.${kind}`)}: ${item.title}, ${item.entry.className}`}
                    onClick={() => onRespond(kind, item)}
                >
                    {t(`respond.${kind}`)}
                </button>
            ))}
        </div>
    );
};

const DoNextItem = ({ item, isFirst, onRespond, t }) => {
    const reason = reasonText(item.question, t);
    const notes = itemNotes(item, t);
    return (
        <li className="ti-next">
            <span className="ti-next-meta">
                <span><bdi>{item.entry.className}</bdi>{' · '}<bdi>{item.entry.subjectName}</bdi></span>
                <b className="ti-decision">{t(`decisions.${item.decision}`)}</b>
            </span>
            <strong className="ti-next-title"><bdi>{item.title}</bdi></strong>
            {reason && (
                <span className="ti-reason" title={reason}>
                    <HiOutlineLightBulb size={15} aria-hidden="true" />
                    <span>{reason}</span>
                </span>
            )}
            <div className="ti-next-foot">
                <div className="ti-next-state">
                    <Progress item={item} t={t} />
                    {notes.length > 0 && (
                        <ul className="ti-notes">
                            {notes.map((note) => <li key={note}>{note}</li>)}
                        </ul>
                    )}
                </div>
                <ResponseButtons item={item} isFirst={isFirst} onRespond={onRespond} t={t} />
            </div>
        </li>
    );
};

const DoNextCard = ({ items, onRespond }) => {
    const { t } = useTranslation('dashboard', { keyPrefix: 'teacherDashboard.improvement.doNext' });

    return (
        <SectionCard
            title={t('title')}
            subtitle={t('subtitle')}
            icon={HiOutlineFlag}
            tone="amber"
            action={<CardLink to="/portal/teacher-academic-excellence">{t('all')}</CardLink>}
        >
            {items.length === 0 ? <EmptyNote icon={HiOutlineCheckCircle}>{t('empty')}</EmptyNote> : (
                <ol className="ti-list">
                    {items.map((item, index) => (
                        <DoNextItem key={item.key} item={item} isFirst={index === 0} onRespond={onRespond} t={t} />
                    ))}
                </ol>
            )}
        </SectionCard>
    );
};

export default DoNextCard;
