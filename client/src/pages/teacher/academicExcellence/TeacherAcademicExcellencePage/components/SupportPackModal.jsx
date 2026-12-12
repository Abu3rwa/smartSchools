import { useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import useFocusTrap from '../../../../../hooks/useFocusTrap';
import curriculumLoopService from '../../../../../services/curriculumLoopService';
import { normalizePackChoice } from '../utils/decisionQueue';

const supportPackErrorMessageKey = (code) => {
  if (code === 'SUPPORT_PACK_NOT_ENOUGH_QUESTIONS') return 'supportPack.notEnough';
  if (code === 'REASSESSMENT_CAP_REACHED') return 'supportPack.capReached';
  if (code === 'SUPPORT_PACK_EXISTS') return 'supportPack.alreadySent';
  if (code === 'SUPPORT_PACK_NO_STUDENTS' || code === 'SUPPORT_PACK_UNKNOWN_STUDENT') return 'supportPack.noStudents';
  if (code === 'AI_GENERATION_FAILED') return 'supportPack.draftFailed';
  return 'supportPack.failed';
};

/**
 * Two fixed items in one step: a short practice and a re-check that opens only
 * after the practice is finished. Questions are reused from ready pools first;
 * the AI is only asked at this teacher step when the teacher chooses to draft
 * the rest, and a drafted re-check waits for review before students see it.
 */
const SupportPackModal = ({ target, t, onClose, onSent, onCopyPrompt, initialChoice, onRemember }) => {
  const [preview, setPreview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [selectedIds, setSelectedIds] = useState([]);
  const [practiceCount, setPracticeCount] = useState(6);
  const [recheckCount, setRecheckCount] = useState(4);
  const [sessionType, setSessionType] = useState('classwork');
  const [questionSource, setQuestionSource] = useState('reuse');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [partial, setPartial] = useState(false);
  const dialogRef = useRef(null);
  const initialChoiceRef = useRef(initialChoice);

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
    setPartial(false);
    setFormError('');
    curriculumLoopService
      .getSupportPack({ cycleId: target.cycleId })
      .then((data) => {
        if (cancelled) return;
        setPreview(data);
        const focusIds = Array.isArray(target?.initialStudentIds) && target.initialStudentIds.length > 0
          ? new Set(target.initialStudentIds.map(String))
          : null;
        setSelectedIds((data?.students || [])
          .filter((student) => !focusIds || focusIds.has(String(student.id)))
          .map((student) => student.id));
        // The teacher's own last choices win over the pack defaults; a first
        // pack starts from the defaults.
        const remembered = initialChoiceRef.current
          ? normalizePackChoice(initialChoiceRef.current)
          : null;
        setPracticeCount(remembered?.practiceCount ?? data?.defaults?.practiceCount ?? 6);
        setRecheckCount(remembered?.recheckCount ?? data?.defaults?.recheckCount ?? 4);
        setSessionType(remembered?.sessionType ?? data?.defaults?.sessionType ?? 'classwork');
      })
      .catch((error) => {
        if (cancelled) return;
        setLoadError(error?.response?.data?.message || t('supportPack.loadFailed'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [target?.cycleId, target?.initialStudentIds, t]);

  if (!target) return null;

  const toggle = (studentId) => {
    setSelectedIds((previous) => (
      previous.includes(studentId)
        ? previous.filter((id) => id !== studentId)
        : [...previous, studentId]
    ));
  };

  const blocked = Boolean(preview?.alreadySent || preview?.capReached);

  const submit = async () => {
    if (busy || blocked) return;
    if (selectedIds.length === 0) {
      setFormError(t('supportPack.noStudents'));
      return;
    }
    setBusy(true);
    setFormError('');
    try {
      const result = await curriculumLoopService.createSupportPack({
        cycleId: target.cycleId,
        payload: {
          studentIds: selectedIds,
          practiceCount,
          recheckCount,
          sessionType,
          questionSource
        }
      });
      if (result?.complete === false) {
        setPartial(true);
        onRemember?.({ practiceCount, recheckCount, sessionType });
        toast.error(t('supportPack.partial'));
        onSent?.();
        return;
      }
      onRemember?.({ practiceCount, recheckCount, sessionType });
      toast.success(
        result?.recheckPendingApproval
          ? t('supportPack.sentPendingApproval')
          : t('supportPack.sent')
      );
      onSent?.();
      onClose?.();
    } catch (error) {
      setFormError(t(supportPackErrorMessageKey(error?.response?.data?.code)));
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
        aria-label={t('supportPack.title')}
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
      >
        <header className="unit-results-modal-header">
          <h3>{t('supportPack.title')}</h3>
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
        <p className="unit-results-modal-hint">{t('supportPack.intro')}</p>

        {loading && <p className="unit-results-muted">{t('supportPack.loading')}</p>}
        {loadError && <p className="unit-results-field-error" role="alert">{loadError}</p>}

        {preview && (
          <>
            {preview.alreadySent && (
              <p className="unit-results-muted">{t('supportPack.alreadySent')}</p>
            )}
            {preview.capReached && (
              <p className="unit-results-muted">{t('supportPack.capReached')}</p>
            )}

            {!blocked && (
              <>
                <section className="ae-drawer-section">
                  <h3>{t('supportPack.students')}</h3>
                  <ul className="unit-results-support-list">
                    {preview.students.map((student) => (
                      <li key={student.id}>
                        <label className="unit-results-support-item">
                          <input
                            type="checkbox"
                            checked={selectedIds.includes(student.id)}
                            onChange={() => toggle(student.id)}
                            disabled={busy}
                          />
                          <span>{student.name || student.id}</span>
                        </label>
                      </li>
                    ))}
                  </ul>
                </section>

                <p className="unit-results-muted">
                  {t('supportPack.available', { total: preview.reuse?.available ?? 0 })}
                  {preview.missedQuestionCount > 0
                    && ` · ${t('supportPack.missedNote', { total: preview.missedQuestionCount })}`}
                </p>

                <div className="support-pack-grid">
                  <label className="unit-results-field">
                    <span>{t('supportPack.practiceCount')}</span>
                    <input
                      type="number"
                      min="1"
                      max="20"
                      value={practiceCount}
                      onChange={(event) => setPracticeCount(Number(event.target.value))}
                      disabled={busy}
                    />
                  </label>
                  <label className="unit-results-field">
                    <span>{t('supportPack.recheckCount')}</span>
                    <input
                      type="number"
                      min="1"
                      max="20"
                      value={recheckCount}
                      onChange={(event) => setRecheckCount(Number(event.target.value))}
                      disabled={busy}
                    />
                  </label>
                  <label className="unit-results-field">
                    <span>{t('supportPack.sessionType')}</span>
                    <select
                      value={sessionType}
                      onChange={(event) => setSessionType(event.target.value)}
                      disabled={busy}
                    >
                      <option value="classwork">{t('supportPack.sessionClasswork')}</option>
                      <option value="homework">{t('supportPack.sessionHomework')}</option>
                    </select>
                  </label>
                </div>

                <fieldset className="support-pack-source">
                  <legend>{t('supportPack.questionSource')}</legend>
                  <label className="unit-results-support-item">
                    <input
                      type="radio"
                      name="support-pack-source"
                      value="reuse"
                      checked={questionSource === 'reuse'}
                      onChange={() => setQuestionSource('reuse')}
                      disabled={busy}
                    />
                    <span>{t('supportPack.reuseOnly')}</span>
                  </label>
                  <label className="unit-results-support-item">
                    <input
                      type="radio"
                      name="support-pack-source"
                      value="draft_rest"
                      checked={questionSource === 'draft_rest'}
                      onChange={() => setQuestionSource('draft_rest')}
                      disabled={busy}
                    />
                    <span>{t('supportPack.draftRest')}</span>
                  </label>
                </fieldset>
              </>
            )}

            {partial && <p className="unit-results-field-error">{t('supportPack.partial')}</p>}
            {formError && <p className="unit-results-field-error" role="alert">{formError}</p>}
          </>
        )}

        <div className="unit-results-modal-actions">
          <span className="unit-results-modal-spacer" />
          {onCopyPrompt && !busy && (
            <button type="button" className="teacher-ae-btn" onClick={onCopyPrompt}>
              {t('prompt.menuButton')}
            </button>
          )}
          <button type="button" className="teacher-ae-btn" onClick={onClose} disabled={busy}>
            {blocked ? t('supportPack.close') : t('supportPack.cancel')}
          </button>
          {!loading && !loadError && !blocked && (
            <button type="button" className="teacher-ae-btn primary" onClick={submit} disabled={busy}>
              {busy
                ? t('supportPack.sending')
                : partial
                  ? t('supportPack.retry')
                  : t('supportPack.send')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default SupportPackModal;
