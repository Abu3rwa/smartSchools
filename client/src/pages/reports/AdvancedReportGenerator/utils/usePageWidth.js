import { useCallback, useState } from 'react';

const COMPACT_BELOW = 740;
const PHONE_BELOW = 560;

const sizeOf = (width) => (width < PHONE_BELOW ? 'phone' : width < COMPACT_BELOW ? 'compact' : 'wide');

/**
 * The room the page itself has. The window width cannot answer this: at 900px
 * the menu leaves far less space than at 1024px with the menu collapsed.
 */
const usePageWidth = () => {
  const [size, setSize] = useState('wide');
  const ref = useCallback((node) => {
    if (!node) return undefined;
    const update = () => setSize(sizeOf(node.clientWidth));
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return [ref, size];
};

export default usePageWidth;
