import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { HiOutlineCheckCircle, HiOutlineFlag, HiOutlineLightBulb } from 'react-icons/hi';
import CardLink from '../CardLink';
import SectionCard from '../SectionCard';
import { toneVar } from '../../constants';
import { academicExcellenceLink } from '../../utils/improvementModel';
import { EmptyNote } from './StatusBlocks';

const DECISION_TONES = { whole_class: 'red', small_group: 'amber', individual: 'purple' };

const reasonText = (question, t) => {
    if (!question) return '';
    if (question.commonWrongAnswer) return t('commonWrongAnswer', { answer: question.commonWrongAnswer });
    return t('missedQuestion', { question: question.text });
};

const DoNextItem = ({ item, isFirst, t }) => {
    const reason = reasonText(item.question, t);
    return (
        <li className="ti-next" style={{ '--tone': toneVar(DECISION_TONES[item.decision]) }}>
            <span
                className="ti-ring"
                style={{ '--p': item.percent }}
                role="img"
                aria-label={t('notYet', { count: item.notYet })}
            >
                <i>{item.notYet}</i>
            </span>
            <div className="ti-next-body">
                <span className="ti-next-meta">
                    <bdi>{item.entry.className}</bdi>{' · '}<bdi>{item.entry.subjectName}</bdi>{' · '}
                    <b>{t(`decisions.${item.decision}`)}</b>
                </span>
                <strong><bdi>{item.title}</bdi></strong>
                {reason && (
                    <span className="ti-reason">
                        <HiOutlineLightBulb size={15} aria-hidden="true" />
                        <span>{reason}</span>
                    </span>
                )}
            </div>
            <Link
                className={`ti-btn ${isFirst ? 'primary' : 'outline'}`}
                to={academicExcellenceLink({ entry: item.entry, standardId: item.standardId })}
            >
                {t(`actions.${item.decision}`)}
            </Link>
        </li>
    );
};

const DoNextCard = ({ items }) => {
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
                        <DoNextItem key={item.key} item={item} isFirst={index === 0} t={t} />
                    ))}
                </ol>
            )}
        </SectionCard>
    );
};

export default DoNextCard;
