import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { HiOutlineCheckCircle, HiOutlineFlag, HiOutlineLightBulb } from 'react-icons/hi';
import CardLink from '../CardLink';
import SectionCard from '../SectionCard';
import { academicExcellenceLink } from '../../utils/improvementModel';
import { EmptyNote } from './StatusBlocks';

const TEACH_FIRST = 'whole_class';

/** One seat per student who answered, filled for each one who is not there yet. */
const Seats = ({ notYet, assessed, label }) => (
    <span className="ti-seats" role="img" aria-label={label}>
        <b>{notYet}</b>
        <span className="ti-seats-plan">
            {Array.from({ length: Math.max(assessed, notYet) }, (_, seat) => (
                <i key={seat} className={seat < notYet ? 'filled' : undefined} />
            ))}
        </span>
    </span>
);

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
    return (
        <li className="ti-next">
            <Seats notYet={item.notYet} assessed={item.assessed} label={t('notYet', { count: item.notYet })} />
            <div className="ti-next-body">
                <span className="ti-next-meta">
                    <bdi>{item.entry.className}</bdi>{' · '}<bdi>{item.entry.subjectName}</bdi>{' · '}
                    <b>{t(`decisions.${item.decision}`)}</b>
                </span>
                <strong><bdi>{item.title}</bdi></strong>
                {item.assessOthersFirst && <span className="ti-next-note">{t('assessOthers', item.assessOthersFirst)}</span>}
                {item.oldDays > 0 && <span className="ti-next-note">{t('oldResult', { count: item.oldDays })}</span>}
                {item.again && <span className="ti-next-note">{t('again', { count: item.notYet })}</span>}
                {item.plan && <span className="ti-next-note">{t('planSaved', { plan: t(`decisions.${item.plan}`) })}</span>}
                {reason && (
                    <span className="ti-reason">
                        <HiOutlineLightBulb size={15} aria-hidden="true" />
                        <span>{reason}</span>
                    </span>
                )}
            </div>
            <ResponseButtons item={item} isFirst={isFirst} onRespond={onRespond} t={t} />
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
