import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { LEARN_HASH } from '../../../../../components/layout/header/studentNav';

const SETTLE_MS = 5000;
const STUDENT_MOVED = ['wheel', 'touchstart', 'pointerdown', 'keydown'];

/**
 * Opens the page at "Learn and practice" when the link asks for it. The work
 * list above arrives later and pushes the section down, so the place is kept
 * until the student moves the page.
 */
const useLearnLink = () => {
  const { hash, key } = useLocation();
  const sectionRef = useRef(null);
  const headingRef = useRef(null);

  useEffect(() => {
    const section = sectionRef.current;
    if (hash !== LEARN_HASH || !section) return undefined;
    const show = () => section.scrollIntoView({ block: 'start', behavior: 'instant' });
    show();
    headingRef.current?.focus({ preventScroll: true });

    const observer = new ResizeObserver(show);
    observer.observe(section.parentElement);
    const stop = () => {
      observer.disconnect();
      clearTimeout(timer);
      STUDENT_MOVED.forEach((name) => window.removeEventListener(name, stop));
    };
    const timer = setTimeout(stop, SETTLE_MS);
    STUDENT_MOVED.forEach((name) => window.addEventListener(name, stop, { passive: true }));
    return stop;
  }, [hash, key]);

  return { sectionRef, headingRef };
};

export default useLearnLink;
