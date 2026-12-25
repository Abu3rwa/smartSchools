import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { HiCheck, HiLockClosed } from 'react-icons/hi';

export const SaveMark = ({ status, answered }) => {
  const { t } = useTranslation(['reading']);
  const key = { saving: 'draftSaving', saved: 'draftSaved', failed: 'draftFailed' }[status]
    || (answered ? 'draftSaved' : null);
  return (
    <span className={`rs-save${key === 'draftFailed' ? ' is-failed' : ''}`} role="status">
      {key === 'draftSaved' ? <HiCheck aria-hidden="true" /> : null}
      {key ? t(`reading:questions.${key}`) : ''}
    </span>
  );
};

/** The question gets the focus when it changes, so a keyboard or a screen reader starts there. */
export const QuestionTitle = ({ id, children, focusKey }) => {
  const ref = useRef(null);
  const shown = useRef(focusKey);
  useEffect(() => {
    if (shown.current === focusKey) return;
    shown.current = focusKey;
    ref.current?.focus({ preventScroll: true });
  }, [focusKey]);
  return <h2 id={id} ref={ref} tabIndex={-1} dir="auto">{children}</h2>;
};

export const LockPanel = ({ gate, onBack }) => {
  const { t } = useTranslation(['reading']);
  return (
    <>
      <div className="rs-scroll">
        <span className="rs-lock" aria-hidden="true"><HiLockClosed /></span>
        <h2>{t('reading:questions.lockedTitle')}</h2>
        <p>{t('reading:questions.lockedReason')}</p>
        <p>
          {gate.remaining > 0
            ? t('reading:story.timeLeft', { count: gate.remaining })
            : t(gate.canFinish ? 'reading:gate.ready' : 'reading:questions.lockedScrollToEnd')}
        </p>
        <div className="rs-bar" aria-hidden="true"><span style={{ inlineSize: `${gate.percent}%` }} /></div>
        <p className="rs-quiet">{t('reading:questions.tabVisibleNote')}</p>
      </div>
      <button type="button" className="rs-button rs-button--go" onClick={onBack}>
        {t('reading:questions.backToStory')}
      </button>
    </>
  );
};
