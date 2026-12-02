import { useRef } from 'react';
import useFocusTrap from '../../../../../hooks/useFocusTrap';

const SideDrawer = ({ open, title, closeLabel, onClose, children, testId }) => {
  const panelRef = useRef(null);

  useFocusTrap({
    active: open,
    containerRef: panelRef,
    onEscape: onClose
  });

  if (!open) return null;

  return (
    <div
      className="ae-drawer-backdrop"
      role="presentation"
      onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}
    >
      <aside
        ref={panelRef}
        className="ae-drawer"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        data-testid={testId}
      >
        <header className="ae-drawer-head">
          <h2>{title}</h2>
          <button type="button" className="ae-icon-btn" onClick={onClose} aria-label={closeLabel}>×</button>
        </header>
        <div className="ae-drawer-body">{children}</div>
      </aside>
    </div>
  );
};

export default SideDrawer;
