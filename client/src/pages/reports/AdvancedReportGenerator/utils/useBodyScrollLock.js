import { useEffect } from 'react';

let locks = 0;
let previousOverflow = '';

// Stops the page behind an open dialog from scrolling. Counted, so a dialog
// opened from another one does not unlock the page when it closes.
const useBodyScrollLock = (active) => {
  useEffect(() => {
    if (!active) return undefined;
    if (locks === 0) {
      previousOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    }
    locks += 1;
    return () => {
      locks -= 1;
      if (locks === 0) document.body.style.overflow = previousOverflow;
    };
  }, [active]);
};

export default useBodyScrollLock;
