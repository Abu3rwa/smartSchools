import { useCallback, useEffect, useRef, useState } from 'react';
import { getStandardsColumnRange, getStandardsScrollDistance } from '../utils/standardsColumnRange';

const INITIAL_RANGE = { first: 0, last: 0, hasPrevious: false, hasNext: false };

const measure = (scroller) => {
  const box = scroller.getBoundingClientRect();
  const isRtl = getComputedStyle(scroller).direction === 'rtl';
  const contentLeft = box.left + scroller.clientLeft;
  const contentRight = contentLeft + scroller.clientWidth;
  const toLogical = (rect) => (isRtl
    ? { start: contentRight - rect.right, end: contentRight - rect.left }
    : { start: rect.left - contentLeft, end: rect.right - contentLeft });
  const [studentHeader, ...standardHeaders] = scroller.querySelectorAll('thead th');
  return {
    isRtl,
    columns: standardHeaders.map((header) => toLogical(header.getBoundingClientRect())),
    viewStart: studentHeader?.offsetWidth || 0,
    viewEnd: scroller.clientWidth,
  };
};

/** Tracks which standard columns are in view and moves between groups of them. */
const useStandardsColumnScroll = (standards) => {
  const scrollerRef = useRef(null);
  const [range, setRange] = useState(INITIAL_RANGE);

  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return undefined;

    const update = () => {
      const { columns, viewStart, viewEnd } = measure(scroller);
      const next = getStandardsColumnRange(columns, viewStart, viewEnd);
      setRange((current) => (
        Object.keys(next).every((key) => current[key] === next[key]) ? current : next
      ));
    };

    const observer = new ResizeObserver(update);
    observer.observe(scroller);
    scroller.addEventListener('scroll', update, { passive: true });
    return () => {
      observer.disconnect();
      scroller.removeEventListener('scroll', update);
    };
  }, [standards]);

  const scrollStandards = useCallback((direction) => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const { columns, viewStart, viewEnd, isRtl } = measure(scroller);
    const distance = getStandardsScrollDistance(columns, viewStart, viewEnd, direction);
    scroller.scrollBy({ left: isRtl ? -distance : distance, behavior: 'smooth' });
  }, []);

  return { scrollerRef, range, scrollStandards };
};

export default useStandardsColumnScroll;
