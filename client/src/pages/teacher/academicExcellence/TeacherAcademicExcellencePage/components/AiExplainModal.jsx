import { useEffect, useRef, useState } from 'react';
import useFocusTrap from '../../../../../hooks/useFocusTrap';
import curriculumLoopService from '../../../../../services/curriculumLoopService';

const aiExplainErrorMessageKey = (code) => {
  if (code === 'AE_AI_EXPLAIN_OFF') return 'aiExplain.turnedOff';
  return 'aiExplain.failed';
};

/**
 * "Why did they get it wrong?" for one standard: the AI sees only authored
 * question wording and counts of wrong answers, never a student's typed answer
 * or identity. The explanation is cached server-side per evidence fingerprint.
 */
const AiExplainModal = ({ target, t, onClose }) => {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const dialogRef = useRef(null);

  useFocusTrap({
    active: Boolean(target),
    containerRef: dialogRef,
    onEscape: onClose
  });

  useEffect(() => {
    if (!target?.standardId) return undefined;
    let cancelled = false;

    curriculumLoopService
      .getMisconceptionSummary({
        classId: target.classId,
        subjectId: target.subjectId,
        academicYear: target.academicYear,
        unitKey: target.unitKey,
        standardId: target.standardId
      })
      .then((result) => {
        if (cancelled) return;
        setData(result);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(t(aiExplainErrorMessageKey(err?.response?.data?.code)));
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [target?.standardId, target?.classId, target?.subjectId, target?.academicYear, target?.unitKey, t]);

  if (!target) return null;

  const misconceptions = Array.isArray(data?.misconceptions) ? data.misconceptions : [];

  return (
    <div className="unit-results-modal-backdrop" role="presentation" onClick={onClose}>
      <div
        ref={dialogRef}
        className="unit-results-modal ai-explain-modal"
        role="dialog"
        aria-modal="true"
        aria-label={t('aiExplain.button')}
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
      >
        <header className="unit-results-modal-header">
          <h3>{t('aiExplain.button')}</h3>
          <button
            type="button"
            className="unit-results-modal-close"
            onClick={onClose}
            aria-label={t('aiExplain.close')}
          >
            ×
          </button>
        </header>

        <p className="unit-results-modal-subtitle">
          {[target.standardCode, target.standardName].filter(Boolean).join(' — ')}
        </p>

        {loading && <p className="unit-results-muted">{t('aiExplain.loading')}</p>}
        {!loading && error && <p className="unit-results-field-error" role="alert">{error}</p>}

        {!loading && !error && data && data.available === false && (
          <p className="unit-results-muted">{t('aiExplain.notEnough')}</p>
        )}

        {!loading && !error && data && data.available !== false && (
          <>
            {data.summary && <p className="ai-explain-summary">{data.summary}</p>}
            {misconceptions.length > 0 && (
              <ul className="ai-explain-list">
                {misconceptions.map((entry, index) => (
                  <li key={`${entry.question}-${index}`} className="ai-explain-item">
                    <p className="ai-explain-question">{entry.question}</p>
                    {entry.likelyMisconception && (
                      <p className="ai-explain-row">
                        <span>{t('aiExplain.misconception')}</span>
                        {entry.likelyMisconception}
                      </p>
                    )}
                    {entry.teachingMove && (
                      <p className="ai-explain-row">
                        <span>{t('aiExplain.teachingMove')}</span>
                        {entry.teachingMove}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </div>
  );
};

export default AiExplainModal;
