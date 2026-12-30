import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import CardLink from '../CardLink';
import SectionCard from '../SectionCard';
import { academicExcellenceLink } from '../../utils/improvementModel';
import { EmptyLine } from './StatusBlocks';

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
    item.again > 0 && t('again', { count: item.again }),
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

const DoNextItem = ({ item, isFirst, showsClass, onRespond, t }) => {
    const reason = reasonText(item.question, t);
    const notes = itemNotes(item, t);
    return (
        <li className="ti-next">
            <div className="ti-next-head">
                <strong className="ti-next-title"><bdi>{item.title}</bdi></strong>
                <b className="ti-decision">{t(`decisions.${item.decision}`)}</b>
            </div>
            <div className="ti-next-meta">
                <span>
                    {showsClass && <><bdi>{item.entry.className}</bdi>{' · '}</>}
                    <bdi>{item.entry.subjectName}</bdi>
                </span>
                {notes.length > 0 && (
                    <ul className="ti-notes">
                        {notes.map((note) => <li key={note}>{note}</li>)}
                    </ul>
                )}
            </div>
            {reason && <p className="ti-reason" title={reason}>{reason}</p>}
            <div className="ti-next-foot">
                <Progress item={item} t={t} />
                <ResponseButtons item={item} isFirst={isFirst} onRespond={onRespond} t={t} />
            </div>
        </li>
    );
};

const DoNextCard = ({ items, showsClass, onRespond }) => {
    const { t } = useTranslation('dashboard', { keyPrefix: 'teacherDashboard.improvement.doNext' });

    return (
        <SectionCard
            title={t('title')}
            subtitle={t('subtitle')}
            action={<CardLink to="/portal/teacher-academic-excellence">{t('all')}</CardLink>}
        >
            {items.length === 0 ? <EmptyLine>{t('empty')}</EmptyLine> : (
                <ol className="ti-list">
                    {items.map((item, index) => (
                        <DoNextItem
                            key={item.key}
                            item={item}
                            isFirst={index === 0}
                            showsClass={showsClass}
                            onRespond={onRespond}
                            t={t}
                        />
                    ))}
                </ol>
            )}
        </SectionCard>
    );
};

export default DoNextCard;
