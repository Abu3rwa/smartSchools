import { useEffect, useRef } from 'react';

const FOCUSABLE = [
  'a[href]',
  'button:not([disabled])',
  'textarea:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  '[tabindex]:not([tabindex="-1"])'
].join(',');

/**
 * Keeps keyboard focus inside an open dialog: Tab cycles, Escape closes, and
 * focus returns to whatever opened it. The labelled dialog itself is rendered
 * by the caller; this only owns the behaviour.
 */
const useModalFocus = ({ open, onClose, initialFocusRef } = {}) => {
  const containerRef = useRef(null);
  const restoreRef = useRef(null);
  // Escape calls the latest handler without running the focus effect again,
  // which would pull focus back to the first control.
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return undefined;
    restoreRef.current = document.activeElement;
    const container = containerRef.current;
    const initial = initialFocusRef?.current
      || container?.querySelector(FOCUSABLE)
      || container;
    initial?.focus?.();

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current?.();
        return;
      }
      if (event.key !== 'Tab' || !container) return;
      const focusable = Array.from(container.querySelectorAll(FOCUSABLE))
        .filter((element) => element.getClientRects().length > 0);
      if (focusable.length === 0) {
        event.preventDefault();
        container.focus?.();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      restoreRef.current?.focus?.();
    };
  }, [open, initialFocusRef]);

  return containerRef;
};

export default useModalFocus;
