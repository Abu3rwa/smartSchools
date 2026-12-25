import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';

const EDGE = 8;

// The menu a teacher opened on purpose. Moving the mouse past a button that
// opens on hover must not close it.
let chosenMenu = null;

/**
 * A toolbar button with a panel under it. It opens on click; with `hover` also
 * when the mouse or keyboard focus reaches it. Escape, a click elsewhere or
 * leaving a hover panel closes it. The panel always stays inside the window.
 */
const ToolMenu = ({ label, ariaLabel, title, buttonClass = '', panelClass = '', panelLabel, hover = false, disabled = false, children }) => {
  const id = useId();
  const rootRef = useRef(null);
  const buttonRef = useRef(null);
  const panelRef = useRef(null);
  const [mode, setMode] = useState('');
  const open = mode !== '' && !disabled;
  const close = () => setMode('');

  useEffect(() => {
    if (!open) return undefined;
    if (mode === 'click') chosenMenu = id;
    const onPointerDown = (event) => {
      if (!rootRef.current?.contains(event.target)) setMode('');
    };
    // Before the page's own Escape, which leaves focus mode.
    const onKeyDown = (event) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.preventDefault();
      if (panelRef.current?.contains(document.activeElement)) buttonRef.current?.focus();
      setMode('');
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      if (chosenMenu === id) chosenMenu = null;
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open, mode, id]);

  useLayoutEffect(() => {
    if (!open) return undefined;
    const fit = () => {
      const panel = panelRef.current;
      if (!panel) return;
      panel.style.transform = '';
      const rect = panel.getBoundingClientRect();
      const width = document.documentElement.clientWidth;
      const shift = rect.left < EDGE ? EDGE - rect.left : Math.min(0, width - EDGE - rect.right);
      if (shift) panel.style.transform = `translateX(${shift}px)`;
      panel.style.maxHeight = `${Math.max(160, window.innerHeight - EDGE - rect.top)}px`;
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [open]);

  const reach = () => {
    if (!chosenMenu || chosenMenu === id) setMode((current) => current || 'hover');
  };
  const hoverProps = hover ? {
    onPointerEnter: (event) => { if (event.pointerType === 'mouse') reach(); },
    onPointerLeave: (event) => { if (event.pointerType === 'mouse') close(); }
  } : {};

  return (
    <div
      ref={rootRef}
      className="ae-menu"
      {...hoverProps}
      onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) close();
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        className={`ae-control ae-menu-trigger ${buttonClass}`}
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        title={title}
        disabled={disabled}
        onFocus={hover ? reach : undefined}
        onClick={() => setMode((current) => (current === 'click' ? '' : 'click'))}
      >
        {label}
      </button>
      {open && (
        <div className="ae-menu-drop">
          <div ref={panelRef} id={id} role="group" aria-label={panelLabel} tabIndex={-1} className={`ae-menu-panel ${panelClass}`}>
            {typeof children === 'function' ? children(close) : children}
          </div>
        </div>
      )}
    </div>
  );
};

export default ToolMenu;
