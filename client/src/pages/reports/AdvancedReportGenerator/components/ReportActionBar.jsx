import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { HiCheckCircle, HiEllipsisHorizontal, HiExclamationTriangle } from 'react-icons/hi2';

/**
 * The page's only action bar. `items` maps each action name from `barActions`
 * to its label, handler and look. On a phone, more than one extra action moves
 * into a "More" list so the main step always has room.
 */
const ReportActionBar = ({ actions, items, size, busy, hint, onBack }) => {
  const { t } = useTranslation(['reportGenerator']);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuId = useId();
  const rootRef = useRef(null);
  const moreRef = useRef(null);
  const several = actions.secondary.length > 1;
  const folded = size === 'phone' && several;
  // The form column is too narrow for one row, so the extras get their own.
  const ownRow = size === 'wide' && several;
  const inline = !folded && !ownRow;
  const showMenu = folded && menuOpen;

  useEffect(() => {
    if (!showMenu) return undefined;
    const onKeyDown = (event) => {
      if (event.key !== 'Escape') return;
      setMenuOpen(false);
      moreRef.current?.focus();
    };
    const onPointerDown = (event) => {
      if (!rootRef.current?.contains(event.target)) setMenuOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [showMenu]);

  const renderAction = (name, look) => {
    const item = items[name];
    return (
      <button
        // A new key per action: focus must not slide from Approve onto Send.
        key={name}
        type="button"
        className={`rg-btn ${item.look || look}`}
        title={item.title}
        disabled={busy || item.disabled}
        onClick={(event) => {
          // The second click of a double click never starts the next action.
          if (event.detail > 1) return;
          setMenuOpen(false);
          item.onClick();
        }}
      >
        {item.working && <span className="rg-spinner" aria-hidden="true" />}
        {item.working || item.label}
      </button>
    );
  };

  const MessageIcon = actions.message === 'sentBanner' ? HiCheckCircle : HiExclamationTriangle;

  return (
    <div className="rg-bar" ref={rootRef} role="group" aria-label={t('actionsLabel')}>
      {actions.message && (
        <p className={`rg-bar-message ${actions.message === 'sentBanner' ? 'is-good' : 'is-warn'}`} role="status">
          <MessageIcon aria-hidden="true" />
          {t(actions.message)}
        </p>
      )}
      {hint && <p className="rg-hint rg-bar-hint">{hint}</p>}
      {showMenu && (
        <div className="rg-bar-menu" id={menuId}>
          {actions.secondary.map((name) => renderAction(name, 'rg-btn-ghost'))}
        </div>
      )}
      {ownRow && (
        <div className="rg-bar-row is-extra">
          {actions.secondary.map((name) => renderAction(name, 'rg-btn-secondary'))}
        </div>
      )}
      <div className="rg-bar-row">
        {actions.back && (
          <button type="button" className="rg-btn rg-btn-ghost rg-bar-back" onClick={onBack} disabled={busy}>
            {t('back')}
          </button>
        )}
        {folded && (
          <button
            type="button"
            ref={moreRef}
            className="rg-btn rg-btn-secondary"
            aria-expanded={showMenu}
            aria-controls={menuId}
            onClick={() => setMenuOpen((open) => !open)}
            disabled={busy}
          >
            <HiEllipsisHorizontal aria-hidden="true" />
            {t('moreActions')}
          </button>
        )}
        {inline && actions.secondary.map((name) => renderAction(name, 'rg-btn-secondary'))}
        {actions.primary && renderAction(actions.primary, 'rg-btn-primary')}
      </div>
    </div>
  );
};

export default ReportActionBar;
