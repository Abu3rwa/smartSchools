import { useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import useFocusTrap from '../../../../../hooks/useFocusTrap';
import curriculumLoopService from '../../../../../services/curriculumLoopService';
import { supportDraftErrorKey } from '../utils/oneTapSupport';

const allIndexes = (list) => (Array.isArray(list) ? list.map((question) => question.index) : []);

const QuestionList = ({ title, questions, kept, onToggle, busy, t }) => (
  <section className="ae-drawer-section">
    <h3>{title}</h3>
    <ol className="support-draft-list">
      {questions.map((question) => (
        <li key={question.index} className="support-draft-item">
          <label className="unit-results-support-item">
            <input
              type="checkbox"
              checked={kept.includes(question.index)}
              onChange={() => onToggle(question.index)}
              disabled={busy}
            />
            <span className="support-draft-text">
              {question.questionText}
              {question.draftedByAi && (
                <span className="unit-results-chip support-draft-ai">{t('oneTap.aiDrafted')}</span>
              )}
            </span>
          </label>
          {question.options.length > 0 && (
            <ul className="support-draft-options">
              {question.options.map((option) => (
                <li
                  key={option.label || option.text}
                  className={option.label && option.label === question.correctAnswer ? 'is-correct' : ''}
                >
                  {option.label ? `${option.label}. ` : ''}{option.text}
                </li>
              ))}
            </ul>
          )}
          {question.options.length === 0 && question.correctAnswer && (
            <p className="support-draft-answer">{t('oneTap.answer', { answer: question.correctAnswer })}</p>
          )}
        </li>
      ))}
    </ol>
  </section>
);

/**
 * The teacher's review of a one-tap support draft. Every drafted question is
 * shown with its answer; the teacher unticks any to leave out, then sends.
 * Students see nothing until Send.
 */
const SupportDraftReviewModal = ({ target, students = [], t, onClose, onSent, onBuildLesson }) => {
  const [preview, setPreview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [keepPractice, setKeepPractice] = useState([]);
  const [keepRecheck, setKeepRecheck] = useState([]);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const dialogRef = useRef(null);

  useFocusTrap({
    active: Boolean(target),
    containerRef: dialogRef,
    onEscape: busy ? undefined : onClose
  });

  useEffect(() => {
    if (!target?.cycleId) return undefined;
    let cancelled = false;
    setLoading(true);
    setLoadError('');
    setPreview(null);
    setFormError('');
    curriculumLoopService
      .getSupportPack({ cycleId: target.cycleId })
      .then((data) => {
        if (cancelled) return;
        setPreview(data);
        setKeepPractice(allIndexes(data?.draft?.practice));
        setKeepRecheck(allIndexes(data?.draft?.recheck));
      })
      .catch((error) => {
        if (!cancelled) setLoadError(error?.response?.data?.message || t('supportPack.loadFailed'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [target?.cycleId, t]);

  if (!target) return null;

  const draft = preview?.draft || null;
  const namesById = new Map((Array.isArray(students) ? students : []).map((student) => [String(student.id), student.name]));
  const studentNames = (draft?.studentIds || []).map((id) => namesById.get(String(id)) || String(id));

  const toggle = (setter) => (index) => setter((previous) => (
    previous.includes(index) ? previous.filter((value) => value !== index) : [...previous, index].sort((a, b) => a - b)
  ));

  const send = async () => {
    if (busy || !draft) return;
    if (keepPractice.length === 0 || keepRecheck.length === 0) {
      setFormError(t('oneTap.keepOne'));
      return;
    }
    setBusy(true);
    setFormError('');
    try {
      const result = await curriculumLoopService.createSupportPack({
        cycleId: target.cycleId,
        payload: { fromDraft: true, keepPractice, keepRecheck }
      });
      if (result?.complete === false) {
        toast.error(t('supportPack.partial'));
        onSent?.();
        return;
      }
      toast.success(result?.recheckPendingApproval ? t('supportPack.sentPendingApproval') : t('oneTap.sent'));
      onSent?.();
      onClose?.();
    } catch (error) {
      setFormError(t(supportDraftErrorKey(error?.response?.data?.code)));
    } finally {
      setBusy(false);
    }
  };

  const discard = async () => {
    if (busy) return;
    setBusy(true);
    setFormError('');
    try {
      await curriculumLoopService.discardSupportDraft({ cycleId: target.cycleId });
      toast.success(t('oneTap.discarded'));
      onSent?.();
      onClose?.();
    } catch {
      setFormError(t('oneTap.discardFailed'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="unit-results-modal-backdrop" role="presentation" onClick={busy ? undefined : onClose}>
      <div
        ref={dialogRef}
        className="unit-results-modal support-pack-modal"
        role="dialog"
        aria-modal="true"
        aria-label={t('oneTap.reviewTitle')}
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
      >
        <header className="unit-results-modal-header">
          <h3>{t('oneTap.reviewTitle')}</h3>
          <button
            type="button"
            className="unit-results-modal-close"
            onClick={onClose}
            disabled={busy}
            aria-label={t('supportPack.close')}
          >
            ×
          </button>
        </header>

        <p className="unit-results-modal-subtitle">
          {[target.standardCode, target.standardName].filter(Boolean).join(' — ')}
        </p>
        <p className="unit-results-modal-hint">{t('oneTap.reviewHint')}</p>

        {loading && <p className="unit-results-muted">{t('supportPack.loading')}</p>}
        {loadError && <p className="unit-results-field-error" role="alert">{loadError}</p>}
        {!loading && !loadError && !draft && (
          <p className="unit-results-muted">{t('oneTap.draftMissing')}</p>
        )}

        {draft && (
          <>
            <p className="unit-results-muted">
              {t('oneTap.forStudents', { count: studentNames.length })}
              {studentNames.length > 0 && `: ${studentNames.join(', ')}`}
            </p>
            <QuestionList
              title={t('oneTap.practiceTitle', {
                kept: keepPractice.length,
                total: draft.practice.length,
                session: draft.sessionType === 'homework' ? t('supportPack.sessionHomework') : t('supportPack.sessionClasswork')
              })}
              questions={draft.practice}
              kept={keepPractice}
              onToggle={toggle(setKeepPractice)}
              busy={busy}
              t={t}
            />
            <QuestionList
              title={t('oneTap.recheckTitle', { kept: keepRecheck.length, total: draft.recheck.length })}
              questions={draft.recheck}
              kept={keepRecheck}
              onToggle={toggle(setKeepRecheck)}
              busy={busy}
              t={t}
            />
            <p className="unit-results-muted">{t('oneTap.recheckNote')}</p>
          </>
        )}

        {formError && <p className="unit-results-field-error" role="alert">{formError}</p>}

        <div className="unit-results-modal-actions">
          {draft && (
            <button type="button" className="teacher-ae-btn" onClick={discard} disabled={busy}>
              {t('oneTap.discard')}
            </button>
          )}
          <span className="unit-results-modal-spacer" />
          {onBuildLesson && (
            <button type="button" className="teacher-ae-btn" onClick={onBuildLesson} disabled={busy}>
              {t('oneTap.buildLesson')}
            </button>
          )}
          <button type="button" className="teacher-ae-btn" onClick={onClose} disabled={busy}>
            {t('supportPack.cancel')}
          </button>
          {draft && (
            <button type="button" className="teacher-ae-btn primary" onClick={send} disabled={busy}>
              {busy ? t('supportPack.sending') : t('oneTap.send')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default SupportDraftReviewModal;
