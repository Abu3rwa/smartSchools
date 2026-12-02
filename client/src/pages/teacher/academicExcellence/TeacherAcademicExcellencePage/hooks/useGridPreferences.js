import { useCallback, useEffect, useState } from 'react';

const STORAGE_PREFIX = 'academicExcellence.hiddenStrands.v1';

const readHidden = (key) => {
  try {
    const raw = window.localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((value) => typeof value === 'string') : [];
  } catch {
    return [];
  }
};

/**
 * Which strand columns the teacher hid. Kept per signed-in user so two staff
 * members on the same browser do not share a column layout.
 */
const useGridPreferences = (userKey) => {
  const storageKey = `${STORAGE_PREFIX}.${userKey || 'default'}`;
  const [hiddenStrands, setHiddenStrands] = useState(() => readHidden(storageKey));

  useEffect(() => {
    setHiddenStrands(readHidden(storageKey));
  }, [storageKey]);

  useEffect(() => {
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(hiddenStrands));
    } catch {
      // A full or disabled storage must not break the grid.
    }
  }, [storageKey, hiddenStrands]);

  const toggleStrand = useCallback((strand) => {
    setHiddenStrands((previous) => (
      previous.includes(strand)
        ? previous.filter((key) => key !== strand)
        : [...previous, strand]
    ));
  }, []);

  const showAllStrands = useCallback(() => setHiddenStrands([]), []);

  return { hiddenStrands, toggleStrand, showAllStrands };
};

export default useGridPreferences;
