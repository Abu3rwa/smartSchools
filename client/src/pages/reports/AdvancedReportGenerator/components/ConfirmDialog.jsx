import { useRef } from 'react';
import useBodyScrollLock from '../utils/useBodyScrollLock';
import useModalFocus from '../utils/useModalFocus';

// A small accessible confirmation. Escape cancels, the cancel button holds the
// initial focus, and Tab stays inside the dialog.
const ConfirmDialog = ({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel,
  busy = false,
  onConfirm,
  onCancel
}) => {
  const cancelRef = useRef(null);
  const containerRef = useModalFocus({ open, onClose: onCancel, initialFocusRef: cancelRef });

  useBodyScrollLock(open);

  if (!open) return null;

  return (
    <div className="rg-dialog-backdrop" role="presentation" onClick={onCancel}>
      <div
        ref={containerRef}
        tabIndex={-1}
        className="rg-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="rg-dialog-title"
        aria-describedby="rg-dialog-description"
        onClick={(event) => event.stopPropagation()}
      >
        <h3 id="rg-dialog-title">{title}</h3>
        <p id="rg-dialog-description">{description}</p>
        <div className="rg-dialog-actions">
          <button
            type="button"
            className="rg-btn rg-btn-ghost"
            ref={cancelRef}
            onClick={onCancel}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            className="rg-btn rg-btn-danger"
            onClick={onConfirm}
            disabled={busy}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};

export default ConfirmDialog;
