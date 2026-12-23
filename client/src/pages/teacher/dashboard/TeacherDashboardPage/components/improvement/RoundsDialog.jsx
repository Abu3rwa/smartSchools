import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import Sheet from '../../../../../../components/curriculumLoop/respond/Sheet';
import useSentActions from '../../../../../../components/curriculumLoop/respond/useSentActions';
import { academicExcellenceLink } from '../../utils/improvementModel';
import { AddStudents } from './SupportCard';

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
                        <details className="rs-question">
                            <summary>
                                <span>
                                    <b><bdi>{round.title}</bdi></b><br />
                                    <small className="rs-hint">
                                        <bdi>{round.entry.className}</bdi>{` · ${day(round.createdAt)} · ${t(`status.${round.status}`)}`}
                                        {round.now !== null && ` · ${t('change', { before: round.before, now: round.now })}`}
                                    </small>
                                </span>
                            </summary>
                            <div className="rs-question-body">
                                <ul className="rs-plain">
                                    {round.students.filter((student) => student.name).map((student) => (
                                        <li key={student.studentId}>
                                            <bdi>{student.name}</bdi>{student.outcome && ` · ${t(`outcomes.${student.outcome}`)}`}
                                        </li>
                                    ))}
                                </ul>
                                <AddStudents round={round} addingId={addingId} onAdd={onAddStudents} t={t} />
                                <Link className="rs-link" to={academicExcellenceLink(round)}>{t('details')}</Link>
                                {round.canUndo && <UndoRound round={round} onChanged={onChanged} />}
                            </div>
                        </details>
                    </li>
                ))}
            </ul>
        </Sheet>
    );
};

export default RoundsDialog;
