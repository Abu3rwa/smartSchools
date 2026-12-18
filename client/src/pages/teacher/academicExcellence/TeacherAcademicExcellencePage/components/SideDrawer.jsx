import { useEffect, useRef } from 'react';
import useFocusTrap from '../../../../../hooks/useFocusTrap';

const SideDrawer = ({
  open,
  title,
  closeLabel,
  onClose,
  children,
  testId,
  wide = false,
  variant = '',
  headerExtra = null,
  heading = null,
  initialFocusRef = null,
  scrollKey = ''
}) => {
  const panelRef = useRef(null);
  const bodyRef = useRef(null);

  useFocusTrap({
    active: open,
    containerRef: panelRef,
    initialFocusRef,
    onEscape: onClose
  });

  // Moving to another student or standard starts the panel at the top.
  useEffect(() => {
    bodyRef.current?.scrollTo?.(0, 0);
  }, [scrollKey]);

  // Floating helpers sit above the backdrop; hide the app's own while the
  // panel is open so they cannot cover its content.
  useEffect(() => {
    if (!open) return undefined;
    document.body.classList.add('ae-drawer-open');
    return () => document.body.classList.remove('ae-drawer-open');
  }, [open]);

  if (!open) return null;

  return (
    <div
      className={`ae-drawer-backdrop${variant ? ` is-${variant}` : ''}`}
      role="presentation"
      onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}
    >
      <aside
        ref={panelRef}
        className={`ae-drawer${wide ? ' is-wide' : ''}${variant ? ` is-${variant}` : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        data-testid={testId}
      >
        <header className="ae-drawer-head">
          <div className="ae-drawer-head-row">
            {heading || <h2>{title}</h2>}
            <button type="button" className="ae-icon-btn" onClick={onClose} aria-label={closeLabel}>×</button>
          </div>
          {headerExtra && <div className="ae-drawer-head-extra">{headerExtra}</div>}
        </header>
        <div className="ae-drawer-body" ref={bodyRef}>{children}</div>
      </aside>
    </div>
  );
};

export default SideDrawer;
