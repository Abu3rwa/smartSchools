import { useRef, useState } from 'react';
import useFocusTrap from '../../../../../hooks/useFocusTrap';
import { reportedLevelPresentation } from '../utils/unitResultsPresentation';

const LevelOverrideModal = ({ target, levelCount = 4, t, busy = false, onSave, onClear, onClose }) => {
  const startingLevel = Number(target?.reported?.level) || Number(target?.computedLevel) || 1;
  const [level, setLevel] = useState(startingLevel);
  const [reason, setReason] = useState(target?.reported?.overridden ? (target?.reported?.overrideReason || '') : '');
  const [showReasonError, setShowReasonError] = useState(false);
  const dialogRef = useRef(null);
  const levelRef = useRef(null);

  useFocusTrap({
    active: Boolean(target),
    containerRef: dialogRef,
    initialFocusRef: levelRef,
    onEscape: busy ? undefined : onClose
  });

  if (!target) return null;

  const levels = Array.from({ length: levelCount }, (_, index) => index + 1);
  const overridden = Boolean(target?.reported?.overridden);

  const submit = () => {
    if (String(reason).trim().length < 3) {
      setShowReasonError(true);
      return;
    }
    onSave({ level: Number(level), reason: String(reason).trim() });
  };

  return (
    <div className="unit-results-modal-backdrop" role="presentation" onClick={onClose}>
      <div
        ref={dialogRef}
        className="unit-results-modal"
        role="dialog"
        aria-modal="true"
        aria-label={t('unitResults.override.title')}
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
      >
        <header className="unit-results-modal-header">
          <h3>{t('unitResults.override.title')}</h3>
          <button type="button" className="unit-results-modal-close" onClick={onClose} aria-label={t('unitResults.override.cancel')}>
            ×
          </button>
        </header>

        <p className="unit-results-modal-subtitle">
          {target.studentName} · {target.standardCode || target.standardName}
        </p>

        <label className="unit-results-field">
          <span>{t('unitResults.override.levelLabel')}</span>
          <select ref={levelRef} value={level} onChange={(event) => setLevel(Number(event.target.value))} disabled={busy}>
            {levels.map((option) => (
              <option key={option} value={option}>
                {option} — {t(reportedLevelPresentation(option, levelCount).labelKey)}
              </option>
            ))}
          </select>
        </label>

        <label className="unit-results-field">
          <span>{t('unitResults.override.reasonLabel')}</span>
          <textarea
            value={reason}
            onChange={(event) => {
              setReason(event.target.value);
              if (showReasonError) setShowReasonError(false);
            }}
            rows={3}
            maxLength={500}
            placeholder={t('unitResults.override.reasonPlaceholder')}
            disabled={busy}
          />
        </label>
        {showReasonError && <p className="unit-results-field-error">{t('unitResults.override.reasonRequired')}</p>}

        <div className="unit-results-modal-actions">
          {overridden && (
            <button type="button" className="teacher-ae-btn danger" onClick={onClear} disabled={busy}>
              {t('unitResults.override.clear')}
            </button>
          )}
          <span className="unit-results-modal-spacer" />
          <button type="button" className="teacher-ae-btn" onClick={onClose} disabled={busy}>
            {t('unitResults.override.cancel')}
          </button>
          <button type="button" className="teacher-ae-btn primary" onClick={submit} disabled={busy}>
            {busy ? t('unitResults.override.saving') : t('unitResults.override.save')}
          </button>
        </div>
      </div>
    </div>
  );
};

export default LevelOverrideModal;
