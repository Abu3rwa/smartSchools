import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { HiOutlineArrowRight, HiOutlineHeart, HiOutlineTrendingUp } from 'react-icons/hi';
import SectionCard from '../SectionCard';
import { toneVar } from '../../constants';
import { academicExcellenceLink } from '../../utils/improvementModel';
import { EmptyNote } from './StatusBlocks';

const ROUND_LIMIT = 4;
const STATUS_TONES = {
    ready_to_close: 'emerald',
    practice_sent: 'purple',
    practice_done: 'amber',
    check_open: 'blue',
    result_in: 'teal',
    started: 'cyan',
    unknown: 'amber'
};

const RoundChange = ({ before, now, t }) => (
    <span className="ti-change" role="img" aria-label={t('change', { before, now })}>
        <small>{t('notYet')}</small>
        <span>{before}</span>
        <span className="td-flip"><HiOutlineArrowRight size={14} /></span>
        <b className={now < before ? 'better' : undefined}>{now}</b>
    </span>
);

/** Students who fell behind after the practice was sent. */
export const AddStudents = ({ round, addingId, onAdd, t }) => (round.uncovered?.length > 0 ? (
    <p className="ti-uncovered">
        <span>{t('uncovered', { count: round.uncovered.length })}</span>
        <button type="button" className="ti-btn outline small" disabled={Boolean(addingId)} onClick={() => onAdd(round)}>
            {addingId === round.id ? t('adding') : t('addThem')}
        </button>
    </p>
) : null);

const SupportCard = ({ support, hasRounds, addingId, onAddStudents, onShowRounds }) => {
    const { t } = useTranslation('dashboard', { keyPrefix: 'teacherDashboard.improvement.support' });
    const { rounds, supported, met } = support;

    return (
        <SectionCard
            title={t('title')}
            icon={HiOutlineTrendingUp}
            tone="emerald"
            action={hasRounds && <button type="button" className="td-link ti-toggle" onClick={onShowRounds}>{t('all')}</button>}
        >
            {rounds.length === 0 ? <EmptyNote icon={HiOutlineHeart}>{t('empty')}</EmptyNote> : (
                <>
                    {supported > 0 && (
                        <p className={`ti-support-total${met > 0 ? ' met' : ''}`}>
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
                                <AddStudents round={round} addingId={addingId} onAdd={onAddStudents} t={t} />
                            </li>
                        ))}
                    </ul>
                </>
            )}
        </SectionCard>
    );
};

export default SupportCard;
