import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import useSentActions from './useSentActions';

const VISIBLE_MS = 30000;

/** Says what was sent and offers Undo, without covering the page. */
const SentNotice = ({ sent, onChanged, onDismiss }) => {
    const { t } = useTranslation('respond');
    const { step, startedCount, busy, failed, withdraw, addCheck } = useSentActions({ sent, onChanged });
    const isLesson = sent.kind === 'lesson';
    const checkMissing = step === 'sent' && sent.rounds.some((round) => round.checkAsked && !round.checkSent);
    const staysOpen = busy || Boolean(failed) || checkMissing || step === 'started';

    useEffect(() => {
        if (staysOpen) return undefined;
        const timer = setTimeout(onDismiss, VISIBLE_MS);
        return () => clearTimeout(timer);
    }, [staysOpen, step, onDismiss]);

    let sentText = t('notice.sent', { count: sent.studentCount });
    if (sent.kind === 'check' && sent.studentName) sentText = t('notice.quizSentTo', { name: sent.studentName });
    else if (sent.kind === 'check') sentText = t('notice.quizSent', { count: sent.studentCount });
    else if (isLesson) sentText = t('notice.lessonSaved');
    else if (sent.studentName) sentText = t('notice.sentTo', { name: sent.studentName });
    const text = {
        sent: sentText,
        undone: t(isLesson ? 'notice.lessonRemoved' : 'notice.undone'),
        started: t('notice.started', { count: startedCount }),
        allStarted: t('notice.allStarted'),
        closed: t('notice.closed'),
        checkAdded: t('notice.checkAdded')
    }[step];

    return createPortal(
        <div className="rs-notice" data-testid="sent-notice">
            <p role="status">
                <b>{text}</b>
                {isLesson && step === 'sent' && <span>{t('notice.lessonNext')}</span>}
                {step === 'started' && <span>{t('notice.answersKept')}</span>}
                {checkMissing && <span>{t('notice.checkMissing')}</span>}
                {failed && <span>{t(`notice.failed.${failed}`)}</span>}
            </p>
            {isLesson && step === 'sent' && <Link to="/portal/live-lessons">{t('notice.openLessons')}</Link>}
            {checkMissing && <button type="button" onClick={addCheck} disabled={busy}>{t('notice.addCheck')}</button>}
            {(step === 'sent' || step === 'checkAdded') && sent.kind !== 'check' && (
                <button type="button" onClick={() => withdraw(false)} disabled={busy}>{busy ? t('wait.moment') : t('undo')}</button>
            )}
            {step === 'started' && (
                <button type="button" onClick={() => withdraw(true)} disabled={busy}>{t('notice.closeOthers')}</button>
            )}
            <button type="button" className="rs-notice-x" onClick={onDismiss} aria-label={t('close')}>×</button>
        </div>,
        document.body
    );
};

export default SentNotice;
