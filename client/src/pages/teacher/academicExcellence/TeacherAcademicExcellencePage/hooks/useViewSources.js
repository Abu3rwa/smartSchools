import { useCallback, useEffect, useState } from 'react';

const STORAGE_PREFIX = 'academicExcellence.viewSources.v1';

const readValue = (key) => {
  try {
    const value = Number(window.localStorage.getItem(key));
    return Number.isInteger(value) && value >= 1 && value <= 5 ? value : null;
  } catch {
    return null;
  }
};

/**
 * The teacher's "sources counted" choice (1 to 5), kept per signed-in user.
 * Null until they pick one, so the school's default applies.
 */
const useViewSources = (userKey) => {
  const storageKey = `${STORAGE_PREFIX}.${userKey || 'default'}`;
  const [viewSources, setViewSourcesState] = useState(() => readValue(storageKey));

  useEffect(() => {
    setViewSourcesState(readValue(storageKey));
  }, [storageKey]);

  const setViewSources = useCallback((value) => {
    const number = Number(value);
    if (!Number.isInteger(number) || number < 1 || number > 5) return;
    setViewSourcesState(number);
    try {
      window.localStorage.setItem(storageKey, String(number));
    } catch {
      // A full or disabled storage must not break the grid.
    }
  }, [storageKey]);

  return { viewSources, setViewSources };
};

export default useViewSources;
