import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { HiOutlineEmojiHappy, HiOutlineUsers } from 'react-icons/hi';
import SectionCard from '../SectionCard';
import { studentTone, toneVar } from '../../constants';
import { academicExcellenceLink } from '../../utils/improvementModel';
import { getInitial } from '../../utils/teacherDashboardPresentation';
import { EmptyNote } from './StatusBlocks';

const SHORT_LIST = 5;
const TONES = { support: 'red', remind: 'amber', recheck: 'blue', praise: 'emerald' };
const MESSAGE_KINDS = { remind: 'practice_reminder', praise: 'well_done' };

const CheckInAction = ({ item, sendingKey, onSend, onRespond, t }) => {
    const label = t(`actions.${item.kind}`);
    const accessibleLabel = `${label}: ${item.name}`;
    const kind = MESSAGE_KINDS[item.kind];

    if (!kind && item.entry.unitKey) {
        return (
            <button
                type="button"
                className="ti-btn tint small"
                aria-label={accessibleLabel}
                onClick={() => onRespond(item.kind === 'recheck' ? 'check' : 'student', item)}
            >
                {label}
            </button>
        );
    }
    if (!kind) {
        return (
            <Link className="ti-btn tint small" to={academicExcellenceLink(item)} aria-label={accessibleLabel}>
                {label}
            </Link>
        );
    }
    return (
        <button
            type="button"
            className="ti-btn tint small"
            aria-label={accessibleLabel}
            disabled={Boolean(sendingKey)}
            onClick={() => onSend({
                key: item.key,
                kind,
                groups: [{ cycleId: item.cycleId, studentIds: [item.studentId] }]
            })}
        >
            {sendingKey === item.key ? t('sending') : label}
        </button>
    );
};

const CheckInCard = ({ items, sendingKey, onSend, onRespond }) => {
    const { t } = useTranslation('dashboard', { keyPrefix: 'teacherDashboard.improvement.checkIn' });
    const [showAll, setShowAll] = useState(false);
    const visible = showAll ? items : items.slice(0, SHORT_LIST);

    return (
        <SectionCard
            title={t('title')}
            icon={HiOutlineUsers}
            tone="pink"
            action={items.length > SHORT_LIST && (
                <button
                    type="button"
                    className="td-link ti-toggle"
                    aria-expanded={showAll}
                    onClick={() => setShowAll((value) => !value)}
                >
                    {showAll ? t('showLess') : t('showAll', { total: items.length })}
                </button>
            )}
        >
            {items.length === 0 ? <EmptyNote icon={HiOutlineEmojiHappy}>{t('empty')}</EmptyNote> : (
                <ul className="ti-people">
                    {visible.map((item) => (
                        <li key={item.key} style={{ '--tone': toneVar(TONES[item.kind]) }}>
                            <span
                                className="td-init"
                                style={{ '--avatar': studentTone(item.studentId) }}
                                aria-hidden="true"
                            >
                                {getInitial(item.name)}
                            </span>
                            <div className="ti-person">
                                {item.entry.unitKey ? (
                                    <button type="button" className="ti-name" onClick={() => onRespond('student', item)}>
                                        <bdi>{item.name}</bdi>
                                    </button>
                                ) : <strong><bdi>{item.name}</bdi></strong>}
                                <span className="ti-person-line">
                                    <bdi>{item.entry.className}</bdi>
                                    <b className="ti-pill">{t(`reasons.${item.kind}`, { count: item.count })}</b>
                                </span>
                            </div>
                            <CheckInAction item={item} sendingKey={sendingKey} onSend={onSend} onRespond={onRespond} t={t} />
                        </li>
                    ))}
                </ul>
            )}
        </SectionCard>
    );
};

export default CheckInCard;
