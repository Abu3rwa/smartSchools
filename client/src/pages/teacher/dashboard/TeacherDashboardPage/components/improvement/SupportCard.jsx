import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { HiOutlineArrowRight, HiOutlineHeart, HiOutlineTrendingUp } from 'react-icons/hi';
import CardLink from '../CardLink';
import SectionCard from '../SectionCard';
import { toneVar } from '../../constants';
import { academicExcellenceLink } from '../../utils/improvementModel';
import { EmptyNote } from './StatusBlocks';

const ROUND_LIMIT = 4;
const STATUS_TONES = {
    ready_to_close: 'emerald',
    recheck_next: 'amber',
    recheck_sent: 'blue',
    practising: 'purple',
    started: 'cyan',
    unknown: 'amber'
};

const RoundChange = ({ before, now, t }) => (
    <span className="ti-change" role="img" aria-label={t('change', { before, now })}>
        <small>{t('notYet')}</small>
        <span>{before}</span>
        <span className="td-flip"><HiOutlineArrowRight size={14} /></span>
        <b>{now}</b>
    </span>
);

const SupportCard = ({ support }) => {
    const { t } = useTranslation('dashboard', { keyPrefix: 'teacherDashboard.improvement.support' });
    const { rounds, supported, met } = support;

    return (
        <SectionCard
            title={t('title')}
            icon={HiOutlineTrendingUp}
            tone="emerald"
            action={<CardLink to="/portal/teacher-academic-excellence">{t('all')}</CardLink>}
        >
            {rounds.length === 0 ? <EmptyNote icon={HiOutlineHeart}>{t('empty')}</EmptyNote> : (
                <>
                    {supported > 0 && (
                        <p className="ti-support-total">
                            <strong>{t('total', { met, supported })}</strong>
                            <span>{t('totalLabel')}</span>
                        </p>
                    )}
                    <ul className="ti-rounds">
                        {rounds.slice(0, ROUND_LIMIT).map((round) => (
                            <li key={round.id} style={{ '--tone': toneVar(STATUS_TONES[round.status]) }}>
                                <Link to={academicExcellenceLink(round)}>
                                    <span className="ti-round-name">
                                        <strong><bdi>{round.title}</bdi></strong>
                                        <span><bdi>{round.entry.className}</bdi></span>
                                    </span>
                                    {round.now !== null && <RoundChange before={round.before} now={round.now} t={t} />}
                                    <span className="ti-status">{t(`status.${round.status}`)}</span>
                                </Link>
                            </li>
                        ))}
                    </ul>
                </>
            )}
        </SectionCard>
    );
};

export default SupportCard;
