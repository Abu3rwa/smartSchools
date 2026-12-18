import { useEffect, useId, useRef, useState } from 'react';

// The order the teacher sees in the Copy AI prompt menu.
const MENU_KINDS = ['live_lesson', 'google_form', 'in_app', 'study_guide', 'full_pack'];
const COPIED_MS = 2500;

const ActionButton = ({ action }) => (
  <button
    type="button"
    className={`ae-td-btn${action.primary ? ' is-primary' : ''}`}
    disabled={action.disabled}
    title={action.disabled ? action.disabledTitle : undefined}
    onClick={action.onClick}
  >
    {action.label}
  </button>
);

/**
 * One "Copy AI prompt" button with a caret. It opens a menu of the five
 * prompt kinds; picking one builds the prompt, copies it, and the button says
 * "Copied" for a moment. When the browser refuses to copy, the text stays on
 * screen to copy by hand.
 */
const CopyPromptMenu = ({ t, onCopy, disabled = false }) => {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const [fallback, setFallback] = useState('');
  const menuId = useId();
  const wrapRef = useRef(null);
  const buttonRef = useRef(null);
  const timerRef = useRef(null);

  useEffect(() => () => clearTimeout(timerRef.current), []);

  useEffect(() => {
    if (!open) return undefined;
    const items = () => Array.from(wrapRef.current?.querySelectorAll('[role="menuitem"]') || []);
    items()[0]?.focus();
    // Runs before the drawer's own Escape handler, so Escape closes the menu
    // and leaves the drawer open.
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
        buttonRef.current?.focus();
        return;
      }
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
      const list = items();
      const index = list.indexOf(document.activeElement);
      if (index === -1) return;
      event.preventDefault();
      event.stopPropagation();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      list[(index + step + list.length) % list.length]?.focus();
    };
    const onPointerDown = (event) => {
      if (!wrapRef.current?.contains(event.target)) setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('mousedown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('mousedown', onPointerDown);
    };
  }, [open]);

  const pick = async (kind) => {
    setOpen(false);
    setBusy(true);
    setError('');
    setFallback('');
    setCopied(false);
    buttonRef.current?.focus();
    try {
      const result = await onCopy(kind);
      if (result?.copied) {
        setCopied(true);
        clearTimeout(timerRef.current);
        timerRef.current = setTimeout(() => setCopied(false), COPIED_MS);
      } else if (result?.text) {
        setFallback(result.text);
      } else {
        setError(t('standardPrompt.loadFailed'));
      }
    } catch (err) {
      setError(err?.response?.data?.message || t('standardPrompt.loadFailed'));
    } finally {
      setBusy(false);
    }
  };

  let label = t('standardPrompt.button');
  if (busy) label = t('standardPrompt.loading');
  else if (copied) label = t('standardPrompt.copied');

  return (
    <div className="ae-td-menuwrap" ref={wrapRef}>
      <button
        ref={buttonRef}
        type="button"
        className={`ae-td-btn${copied ? ' is-copied' : ''}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        disabled={disabled || busy}
        onClick={() => setOpen((value) => !value)}
      >
        {copied && <span aria-hidden="true">✓</span>}
        {label}
        <span className="ae-td-caret" aria-hidden="true">▾</span>
      </button>
      {open && (
        <div id={menuId} className="ae-td-menu" role="menu" aria-label={t('standardPrompt.kindLabel')}>
          {MENU_KINDS.map((kind) => (
            <button key={kind} type="button" role="menuitem" onClick={() => pick(kind)}>
              {t(`standardPrompt.kinds.${kind}`)}
            </button>
          ))}
        </div>
      )}
      <span className="ae-td-sr" role="status">{copied ? t('standardPrompt.copied') : ''}</span>
      {error && <p className="ae-td-hintline is-error" role="alert">{error}</p>}
      {fallback && (
        <div className="ae-td-fallback">
          <p className="ae-td-hintline">{t('standardPrompt.pasteHint')}</p>
          <textarea readOnly rows={4} value={fallback} onFocus={(event) => event.target.select()} />
        </div>
      )}
    </div>
  );
};

/**
 * The next step for this student under the new scoring: one sentence and the
 * buttons for this student's state. A support action that is not open yet
 * (early read) shows dashed with the reason under it.
 */
const TeachingNextStep = ({
  t,
  text,
  actions = [],
  lockedAction = null,
  onCopyPrompt = null,
  promptDisabled = false,
  moreActions = [],
  statusText = '',
  savedText = ''
}) => (
  <section className="ae-td-next" aria-label={t('unitResults.drawer.suggestedStudent')} data-testid="ae-td-next">
    <h3 className="ae-td-h3">{t('unitResults.drawer.suggestedStudent')}</h3>
    <p className="ae-td-next-text">{text}</p>

    {(actions.length > 0 || lockedAction || onCopyPrompt) && (
      <div className="ae-td-actions">
        {actions.map((action) => <ActionButton key={action.key} action={action} />)}
        {lockedAction && (
          <button type="button" className="ae-td-btn" disabled aria-describedby="ae-td-locked-hint">
            {lockedAction.label}
          </button>
        )}
        {onCopyPrompt && <CopyPromptMenu t={t} onCopy={onCopyPrompt} disabled={promptDisabled} />}
      </div>
    )}
    {lockedAction?.caption && (
      <p className="ae-td-hintline" id="ae-td-locked-hint">{lockedAction.caption}</p>
    )}

    {moreActions.length > 0 && (
      <details className="ae-td-more">
        <summary>{t('unitResults.drawer.moreActions')}</summary>
        <div className="ae-td-actions">
          {moreActions.map((action) => <ActionButton key={action.key} action={action} />)}
        </div>
      </details>
    )}

    {statusText && <p className="ae-td-hintline" role="status">{statusText}</p>}
    {savedText && <p className="ae-drawer-saved" role="status">{savedText}</p>}
  </section>
);

export default TeachingNextStep;
