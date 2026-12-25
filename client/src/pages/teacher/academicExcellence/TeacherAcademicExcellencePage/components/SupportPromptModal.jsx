import { useEffect, useRef, useState } from 'react';
import useFocusTrap from '../../../../../hooks/useFocusTrap';
import curriculumLoopService from '../../../../../services/curriculumLoopService';
import { MAX_IMPORT_ROWS, parseQuestionImport } from '../../../../../utils/questionImportCsv';

/**
 * Copy AI prompt (D3). Builds a ready-to-paste prompt from the cycle's visible
 * evidence, so the teacher can use an outside AI tool. The prompt carries only
 * S-refs; the local key below maps each ref to a name on this screen and is
 * never copied. Questions pasted back from the outside tool are checked with
 * the same parser the assignment import uses and exported as CSV to bring in.
 */
const fatalKey = (fatal) => {
  if (fatal === 'empty') return 'prompt.fatalEmpty';
  if (fatal === 'missingHeaders') return 'prompt.fatalMissingHeaders';
  if (fatal === 'noRows') return 'prompt.fatalNoRows';
  if (fatal === 'tooManyRows') return 'prompt.fatalTooManyRows';
  if (fatal === 'brokenQuote') return 'prompt.fatalBrokenQuote';
  return 'prompt.pasteError';
};

const copyToClipboard = async (text) => {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    document.body.appendChild(area);
    area.select();
    document.execCommand('copy');
    document.body.removeChild(area);
  }
};

const downloadText = (text, fileName) => {
  const blob = new Blob(['\uFEFF', text], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

const SupportPromptModal = ({ target, students = [], t, onClose }) => {
  const [kind, setKind] = useState('questions');
  const [lang, setLang] = useState('en');
  const [count, setCount] = useState(6);
  const [prompt, setPrompt] = useState('');
  const [refs, setRefs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [copied, setCopied] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [parsed, setParsed] = useState(null);
  const dialogRef = useRef(null);

  useFocusTrap({ active: Boolean(target), containerRef: dialogRef, onEscape: onClose });

  const nameById = new Map(
    (Array.isArray(students) ? students : []).map((student) => [String(student.id), student.name || String(student.id)])
  );

  const fetchPrompt = (options = {}) => {
    if (!target?.cycleId) return;
    const nextKind = options.kind ?? kind;
    const nextLang = options.lang ?? lang;
    const nextCount = options.count ?? count;
    setLoading(true);
    setLoadError('');
    curriculumLoopService
      .getSupportPrompt({
        cycleId: target.cycleId,
        kind: nextKind,
        lang: nextLang,
        count: nextKind === 'questions' ? nextCount : undefined
      })
      .then((data) => {
        setPrompt(data?.prompt || '');
        setRefs(Array.isArray(data?.refs) ? data.refs : []);
      })
      .catch((error) => {
        setLoadError(error?.response?.data?.message || t('prompt.loadFailed'));
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (!target?.cycleId) return undefined;
    let cancelled = false;
    curriculumLoopService
      .getSupportPrompt({ cycleId: target.cycleId, kind: 'questions', lang: 'en', count: 6 })
      .then((data) => {
        if (cancelled) return;
        setPrompt(data?.prompt || '');
        setRefs(Array.isArray(data?.refs) ? data.refs : []);
      })
      .catch((error) => {
        if (cancelled) return;
        setLoadError(error?.response?.data?.message || t('prompt.loadFailed'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [target?.cycleId, t]);

  if (!target) return null;

  const handleCopy = async () => {
    if (!prompt) return;
    await copyToClipboard(prompt);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleCheck = () => {
    if (!pasteText.trim()) {
      setParsed(null);
      return;
    }
    const result = parseQuestionImport(pasteText);
    setParsed(result);
  };

  const validRows = parsed?.rows?.filter((row) => row.errors.length === 0) || [];
  const invalidRows = parsed?.rows?.filter((row) => row.errors.length > 0) || [];

  return (
    <div className="unit-results-modal-backdrop" role="presentation" onClick={onClose}>
      <div
        ref={dialogRef}
        className="unit-results-modal support-pack-modal"
        role="dialog"
        aria-modal="true"
        aria-label={t('prompt.title')}
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
      >
        <header className="unit-results-modal-header">
          <h3>{t('prompt.title')}</h3>
          <button type="button" className="unit-results-modal-close" onClick={onClose} aria-label={t('prompt.close')}>
            ×
          </button>
        </header>

        <p className="unit-results-modal-subtitle">
          {[target.standardCode, target.standardName].filter(Boolean).join(' — ')}
        </p>
        <p className="unit-results-modal-hint">{t('prompt.intro')}</p>

        <div className="support-pack-grid">
          <label className="unit-results-field">
            <span>{t('prompt.kind')}</span>
            <select value={kind} onChange={(event) => { setKind(event.target.value); fetchPrompt({ kind: event.target.value }); }}>
              <option value="questions">{t('prompt.kindQuestions')}</option>
              <option value="lesson">{t('prompt.kindLesson')}</option>
              <option value="task">{t('prompt.kindTask')}</option>
            </select>
          </label>
          <label className="unit-results-field">
            <span>{t('prompt.lang')}</span>
            <select value={lang} onChange={(event) => { setLang(event.target.value); fetchPrompt({ lang: event.target.value }); }}>
              <option value="en">{t('prompt.langEn')}</option>
              <option value="ar">{t('prompt.langAr')}</option>
            </select>
          </label>
          {kind === 'questions' && (
            <label className="unit-results-field">
              <span>{t('prompt.count')}</span>
              <input
                type="number"
                min="1"
                max="20"
                value={count}
                onChange={(event) => setCount(Number(event.target.value))}
                onBlur={() => fetchPrompt({ count })}
              />
            </label>
          )}
        </div>

        {loading && <p className="unit-results-muted">{t('prompt.loading')}</p>}
        {loadError && <p className="unit-results-field-error" role="alert">{loadError}</p>}

        {!loading && !loadError && (
          <>
            <div className="support-prompt-actions">
              <button type="button" className="teacher-ae-btn" onClick={() => fetchPrompt()}>
                {t('prompt.getPrompt')}
              </button>
              <button type="button" className="teacher-ae-btn primary" onClick={handleCopy} disabled={!prompt}>
                {copied ? t('prompt.copied') : t('prompt.copy')}
              </button>
            </div>

            <label className="unit-results-field">
              <span>{t('prompt.promptLabel')}</span>
              <textarea className="support-prompt-text" rows={8} value={prompt} readOnly dir="ltr" />
            </label>

            <section className="ae-drawer-section">
              <h3>{t('prompt.refKeyTitle')}</h3>
              <p className="unit-results-muted">{t('prompt.refKeyHint')}</p>
              {refs.length > 0 ? (
                <ul className="support-prompt-refs">
                  {refs.map((entry) => (
                    <li key={entry.ref}>
                      <strong>{entry.ref}</strong>
                      <span>{nameById.get(String(entry.studentId)) || t('prompt.refUnknown')}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="unit-results-muted">{t('prompt.noRefs')}</p>
              )}
            </section>

            <section className="ae-drawer-section">
              <h3>{t('prompt.pasteTitle')}</h3>
              <p className="unit-results-muted">{t('prompt.pasteHint')}</p>
              <textarea
                className="support-prompt-text"
                rows={5}
                value={pasteText}
                onChange={(event) => { setPasteText(event.target.value); setParsed(null); }}
                placeholder={t('prompt.pastePlaceholder')}
                dir="ltr"
              />
              <div className="support-prompt-actions">
                <button type="button" className="teacher-ae-btn" onClick={handleCheck} disabled={!pasteText.trim()}>
                  {t('prompt.check')}
                </button>
                {validRows.length > 0 && (
                  <button
                    type="button"
                    className="teacher-ae-btn"
                    onClick={() => downloadText(pasteText, 'support-questions.csv')}
                  >
                    {t('prompt.downloadCsv')}
                  </button>
                )}
              </div>

              {parsed?.fatal && (
                <p className="unit-results-field-error" role="alert">
                  {t(fatalKey(parsed.fatal), {
                    columns: parsed.fatalParams?.columns,
                    max: parsed.fatalParams?.max ?? MAX_IMPORT_ROWS
                  })}
                </p>
              )}

              {parsed && !parsed.fatal && (
                <p className="unit-results-muted">
                  {t('prompt.validSummary', { valid: validRows.length, invalid: invalidRows.length })}
                  {invalidRows.length > 0 && ` · ${t('prompt.invalidLines', {
                    lines: invalidRows.slice(0, 8).map((row) => row.line).join(', ')
                  })}`}
                </p>
              )}
            </section>
          </>
        )}

        <div className="unit-results-modal-actions">
          <span className="unit-results-modal-spacer" />
          <button type="button" className="teacher-ae-btn" onClick={onClose}>
            {t('prompt.close')}
          </button>
        </div>
      </div>
    </div>
  );
};

export default SupportPromptModal;
