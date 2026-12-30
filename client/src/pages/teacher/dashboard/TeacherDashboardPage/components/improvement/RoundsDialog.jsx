import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import SupportProgress from '../../../../../../components/curriculumLoop/SupportProgress';
import Sheet from '../../../../../../components/curriculumLoop/respond/Sheet';
import useSentActions from '../../../../../../components/curriculumLoop/respond/useSentActions';
import curriculumLoopService from '../../../../../../services/curriculumLoopService';
import { academicExcellenceLink } from '../../utils/improvementModel';
import AddStudents from './AddStudents';

const UndoRound = ({ round, onChanged }) => {
    const { t } = useTranslation('respond');
    const { step, startedCount, busy, failed, withdraw } = useSentActions({
        sent: { rounds: [{ roundId: round.id }] }, onChanged
    });
    return (
        <div className="rs-row-actions" role="status">
            {step === 'sent' && (
                <button type="button" className="rs-link" onClick={() => withdraw(false)} disabled={busy}>
                    {busy ? t('wait.moment') : t('undo')}
                </button>
            )}
            {step === 'started' && (
                <>
                    <span className="rs-hint">{t('notice.started', { count: startedCount })}. {t('notice.answersKept')}</span>
                    <button type="button" className="rs-link" onClick={() => withdraw(true)} disabled={busy}>{t('notice.closeOthers')}</button>
                </>
            )}
            {step === 'allStarted' && <span className="rs-hint">{t('notice.allStarted')}</span>}
            {step === 'closed' && <span className="rs-hint">{t('notice.closed')}</span>}
            {failed && <span className="rs-problem">{t('notice.failed.undo')}</span>}
        </div>
    );
};

/**
 * Ending support early, after one question, or Close in one press for a round
 * where everyone passed but that is still open.
 */
const focusOnce = (button) => button?.focus();

const EndRound = ({ round, onChanged, t }) => {
    const [asking, setAsking] = useState(false);
    const [busy, setBusy] = useState(false);
    const [failed, setFailed] = useState(false);
    const end = async () => {
        setBusy(true);
        setFailed(false);
        try {
            await curriculumLoopService.closeReteachCycle({ cycleId: round.id });
            onChanged();
        } catch {
            setFailed(true);
            setBusy(false);
        }
    };
    const problem = failed && <span className="rs-problem" role="alert">{t('endFailed')}</span>;

    if (round.canClose) {
        return (
            <>
                <button type="button" className="rs-btn small" onClick={end} disabled={busy}>{busy ? t('ending') : t('closeRound')}</button>
                {problem}
            </>
        );
    }
    if (!asking) {
        return <button type="button" className="rs-link" onClick={() => setAsking(true)}>{t('end')}</button>;
    }
    return (
        <div className="rs-box rs-ask" role="group" aria-label={t('end')}>
            <b>{t('endAsk')}</b>
            {t('endText')}
            <div className="rs-row-actions">
                <button type="button" className="rs-btn small" onClick={() => setAsking(false)} disabled={busy} ref={focusOnce}>{t('keep')}</button>
                <button type="button" className="rs-btn small danger" onClick={end} disabled={busy}>{busy ? t('ending') : t('end')}</button>
            </div>
            {problem}
        </div>
    );
};

// A small round shows its students straight away; a class-sized one stays folded.
const SHOWN_OPEN = 6;

/** Every support round in these classes, with where each student is now. */
const RoundsDialog = ({ rounds, locale, addingId, onAddStudents, onChanged, onClose }) => {
    const { t } = useTranslation('dashboard', { keyPrefix: 'teacherDashboard.improvement.support' });
    const { ready } = useTranslation('respond');
    const day = (value) => new Date(value).toLocaleDateString(locale, { day: 'numeric', month: 'short' });

    if (!ready) return null;
    return (
        <Sheet title={t('all')} subtitle={<p>{t('allText')}</p>} cancelLabel={t('close')} onClose={onClose} testId="support-rounds">
            <ul className="rs-ways">
                {rounds.map((round) => (
                    <li key={round.id}>
                        <details className="rs-question" open={round.students.length <= SHOWN_OPEN}>
                            <summary>
                                <span>
                                    <b><bdi>{round.title}</bdi></b><br />
                                    <small className="rs-hint">
                                        <bdi>{round.entry.className}</bdi>{` · ${day(round.createdAt)} · ${t(`status.${round.status}`)}`}
                                        {round.now !== null && round.students.length > 1 && ` · ${t('change', { before: round.before, now: round.now })}`}
                                    </small>
                                </span>
                            </summary>
                            <div className="rs-question-body">
                                <ul className="rs-plain rs-people">
                                    {round.students.filter((student) => student.name).map((student) => (
                                        <li key={student.studentId}>
                                            <bdi>{student.name}</bdi>
                                            {(round.open || student.step) && <SupportProgress step={student.step} percent={student.percent} />}
                                        </li>
                                    ))}
                                </ul>
                                <AddStudents round={round} addingId={addingId} onAdd={onAddStudents} t={t} />
                                <div className="rs-row-actions">
                                    <Link className="rs-link" to={academicExcellenceLink(round)}>{t('details')}</Link>
                                    {round.canUndo && <UndoRound round={round} onChanged={onChanged} />}
                                    {round.open && <EndRound round={round} onChanged={onChanged} t={t} />}
                                </div>
                            </div>
                        </details>
                    </li>
                ))}
            </ul>
        </Sheet>
    );
};

export default RoundsDialog;
