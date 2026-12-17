import { useRef, useState } from 'react';
import useFocusTrap from '../../../../../hooks/useFocusTrap';
import curriculumLoopService from '../../../../../services/curriculumLoopService';
import { STANDARD_PROMPT_KINDS, copyPromptText } from '../utils/standardPrompt';

/**
 * Copy prompt for one standard's Not yet or Approaching group. The teacher
 * picks what to make (live lesson, Google Form, in-app questions, study guide
 * PDF or all of them), the prompt is built from the screen's own data and
 * copied, and the teacher pastes it into their AI. Nothing is created here.
 */
const StandardPromptModal = ({ target, scope, t, onClose }) => {
  const [lang, setLang] = useState('en');
  const [kind, setKind] = useState('');
  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [copied, setCopied] = useState(false);
  const dialogRef = useRef(null);

  useFocusTrap({ active: Boolean(target), containerRef: dialogRef, onEscape: onClose });

  if (!target) return null;

  const copy = async (text) => {
    const ok = await copyPromptText(text);
    setCopied(ok);
    if (ok) setTimeout(() => setCopied(false), 2500);
  };

  const load = async (nextKind, nextLang = lang) => {
    setKind(nextKind);
    setLoading(true);
    setLoadError('');
    setPrompt('');
    setCopied(false);
    try {
      const data = await curriculumLoopService.getStandardPrompt({
        ...scope,
        standardId: target.standard.id,
        group: target.group,
        kind: nextKind,
        lang: nextLang
      });
      const text = data?.prompt || '';
      setPrompt(text);
      if (text) await copy(text);
    } catch (error) {
      setLoadError(error?.response?.data?.message || t('standardPrompt.loadFailed'));
    } finally {
      setLoading(false);
    }
  };

  const groupLabel = target.group === 'approaching'
    ? t('standardPrompt.groupApproaching', { count: target.count })
    : t('standardPrompt.groupNotYet', { count: target.count });

  return (
    <div className="unit-results-modal-backdrop" role="presentation" onClick={onClose}>
      <div
        ref={dialogRef}
        className="unit-results-modal support-pack-modal"
        role="dialog"
        aria-modal="true"
        aria-label={t('standardPrompt.title')}
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
      >
        <header className="unit-results-modal-header">
          <h3>{t('standardPrompt.title')}</h3>
          <button type="button" className="unit-results-modal-close" onClick={onClose} aria-label={t('standardPrompt.close')}>
            ×
          </button>
        </header>

        <p className="unit-results-modal-subtitle">
          {[target.standard.code, target.standard.name].filter(Boolean).join(' — ')} · {groupLabel}
        </p>
        <p className="unit-results-modal-hint">{t('standardPrompt.intro')}</p>

        <label className="unit-results-field">
          <span>{t('standardPrompt.lang')}</span>
          <select
            value={lang}
            onChange={(event) => {
              setLang(event.target.value);
              if (kind) load(kind, event.target.value);
            }}
          >
            <option value="en">{t('standardPrompt.langEn')}</option>
            <option value="ar">{t('standardPrompt.langAr')}</option>
          </select>
        </label>

        <div className="standard-prompt-kinds" role="group" aria-label={t('standardPrompt.kindLabel')}>
          {STANDARD_PROMPT_KINDS.map((value) => (
            <button
              key={value}
              type="button"
              className={`teacher-ae-btn${value === 'full_pack' ? ' primary' : ''}${kind === value ? ' is-active' : ''}`}
              disabled={loading}
              onClick={() => load(value)}
            >
              {t(`standardPrompt.kinds.${value}`)}
            </button>
          ))}
        </div>

        {loading && <p className="unit-results-muted">{t('standardPrompt.loading')}</p>}
        {loadError && <p className="unit-results-field-error" role="alert">{loadError}</p>}

        {prompt && !loading && (
          <>
            <div className="support-prompt-actions">
              <button type="button" className="teacher-ae-btn primary" onClick={() => copy(prompt)}>
                {copied ? t('standardPrompt.copied') : t('standardPrompt.copy')}
              </button>
            </div>
            <p className="unit-results-modal-hint">{t('standardPrompt.pasteHint')}</p>
            <textarea
              className="standard-prompt-text"
              readOnly
              value={prompt}
              rows={12}
              aria-label={t('standardPrompt.title')}
              onFocus={(event) => event.target.select()}
            />
          </>
        )}
      </div>
    </div>
  );
};

export default StandardPromptModal;
