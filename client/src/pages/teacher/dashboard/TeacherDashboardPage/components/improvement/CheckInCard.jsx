import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import SectionCard from '../SectionCard';
import { studentTone, toneVar } from '../../constants';
import { markingLink } from '../../../../../../utils/supportSteps';
import { academicExcellenceLink, countUncovered } from '../../utils/improvementModel';
import { getInitial } from '../../utils/teacherDashboardPresentation';
import { EmptyLine } from './StatusBlocks';

const SHORT_LIST = 5;
const BLOCK_LIMIT = 8;
const TONES = {
    help_again: 'red', more_help: 'red', support: 'red', report_quiz: 'blue', mark: 'amber', remind: 'amber', remind_quiz: 'amber', praise: 'emerald'
};
const MESSAGE_KINDS = { remind: 'practice_reminder', remind_quiz: 'quiz_reminder', praise: 'well_done' };

const CheckInAction = ({ item, isFirst, sendingKey, onSend, onRespond, t }) => {
    const kind = MESSAGE_KINDS[item.kind];
    const className = `ti-btn small ${isFirst && !kind ? 'primary' : 'outline'}`;
    const label = t(`actions.${item.kind}`);
    const accessibleLabel = `${label}: ${item.name}`;

    if (item.kind === 'mark') {
        return <Link className={className} to={markingLink(item.quiz)} aria-label={accessibleLabel}>{label}</Link>;
    }
    if (!kind && item.entry.unitKey) {
        return (
            <button
                type="button"
                className={className}
                aria-label={accessibleLabel}
                onClick={() => onRespond(item.kind === 'report_quiz' ? 'quiz' : 'student', item)}
            >
                {label}
            </button>
        );
    }
    if (!kind) {
        return (
            <Link className={className} to={academicExcellenceLink(item)} aria-label={accessibleLabel}>
                {label}
            </Link>
        );
    }
    return (
        <button
            type="button"
            className={className}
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

/** One block for each standard not met yet. The text beside them says the number. */
const StandardBlocks = ({ count }) => (
    <span className="ti-blocks" aria-hidden="true">
        {Array.from({ length: Math.min(count, BLOCK_LIMIT) }, (_, block) => <i key={block} />)}
    </span>
);

const supportText = ({ rounds, supported, met }, t) => {
    if (rounds.length === 0) return t('empty');
    if (supported > 0) return `${t('total', { met, supported })} ${t('totalLabel')}`;
    return t('running', { count: rounds.length });
};

/** Whether the help already given is working, in one line over the students who need it. */
const SupportLine = ({ support, hasRounds, onShowRounds }) => {
    const { t } = useTranslation('dashboard', { keyPrefix: 'teacherDashboard.improvement.support' });
    const uncovered = countUncovered(support.rounds);
    return (
        <div className="ti-support">
            <p>{supportText(support, t)}</p>
            {uncovered > 0 && (
                <button type="button" className="ti-link" onClick={onShowRounds}>
                    {t('moreNeedHelp', { count: uncovered })}
                </button>
            )}
            {hasRounds && (
                <button type="button" className="ti-link" onClick={onShowRounds}>{t('all')}</button>
            )}
        </div>
    );
};

const CheckInRow = ({ item, isFirst, showsClass, sendingKey, onSend, onRespond, t }) => {
    const reason = t(`reasons.${item.kind}`, { count: item.count });
    return (
        <li style={{ '--tone': toneVar(TONES[item.kind]) }}>
            <span className="td-init" style={{ '--avatar': studentTone(item.studentId) }} aria-hidden="true">
                {getInitial(item.name)}
            </span>
            <div className="ti-person">
                {item.entry.unitKey ? (
                    <button type="button" className="ti-name" onClick={() => onRespond('student', item)}>
                        <bdi>{item.name}</bdi>
                    </button>
                ) : <strong><bdi>{item.name}</bdi></strong>}
                <span className="ti-person-line">
                    {showsClass && <bdi>{item.entry.className}</bdi>}
                    {item.kind === 'support' ? (
                        <>
                            <StandardBlocks count={item.count} />
                            <span>{reason}</span>
                        </>
                    ) : <b className="ti-pill">{reason}</b>}
                </span>
            </div>
            <CheckInAction
                item={item}
                isFirst={isFirst}
                sendingKey={sendingKey}
                onSend={onSend}
                onRespond={onRespond}
                t={t}
            />
        </li>
    );
};

const CheckInCard = ({ items, support, hasRounds, showsClass, sendingKey, onSend, onRespond, onShowRounds }) => {
    const { t } = useTranslation('dashboard', { keyPrefix: 'teacherDashboard.improvement.checkIn' });
    const [showAll, setShowAll] = useState(false);
    const visible = showAll ? items : items.slice(0, SHORT_LIST);

    return (
        <SectionCard
            title={t('title')}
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
            <SupportLine support={support} hasRounds={hasRounds} onShowRounds={onShowRounds} />
            {items.length === 0 ? <EmptyLine>{t('empty')}</EmptyLine> : (
                <ul className="ti-people">
                    {visible.map((item, index) => (
                        <CheckInRow
                            key={item.key}
                            item={item}
                            isFirst={index === 0}
                            showsClass={showsClass}
                            sendingKey={sendingKey}
                            onSend={onSend}
                            onRespond={onRespond}
                            t={t}
                        />
                    ))}
                </ul>
            )}
        </SectionCard>
    );
};

export default CheckInCard;
