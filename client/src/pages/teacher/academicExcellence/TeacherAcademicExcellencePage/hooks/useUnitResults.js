import { useCallback, useEffect, useState } from 'react';
import curriculumLoopService from '../../../../../services/curriculumLoopService';

const messageOf = (error, fallback) => error?.response?.data?.message || fallback;

/**
 * Loads the unit list for (class, subject, year) and the results for the
 * chosen unit. Unit and results requests keep their own loading/error state so
 * a failed results load never renders as "no evidence". When the chosen unit
 * is not in the list (or nothing is chosen yet) the first unit is used.
 */
const useUnitResults = ({
  classId,
  subjectId,
  academicYear,
  unitKey,
  unitsFailedText,
  loadFailedText
}) => {
  const scopeReady = Boolean(classId && subjectId);
  const unitsKey = scopeReady ? [classId, subjectId, academicYear || ''].join(':') : '';

  const [refreshToken, setRefreshToken] = useState(0);
  const [unitsResult, setUnitsResult] = useState({ key: '', units: null, error: '' });
  const [resultsResult, setResultsResult] = useState({ key: '', data: null, error: '' });

  useEffect(() => {
    if (!unitsKey) return undefined;
    let cancelled = false;

    curriculumLoopService
      .listUnits({ classId, subjectId, academicYear })
      .then((data) => {
        if (cancelled) return;
        setUnitsResult({
          key: unitsKey,
          units: Array.isArray(data?.units) ? data.units : [],
          error: ''
        });
      })
      .catch((error) => {
        if (cancelled) return;
        setUnitsResult({ key: unitsKey, units: null, error: messageOf(error, unitsFailedText) });
      });

    return () => {
      cancelled = true;
    };
  }, [unitsKey, refreshToken, classId, subjectId, academicYear, unitsFailedText]);

  const unitsFresh = Boolean(unitsKey) && unitsResult.key === unitsKey;
  const units = unitsFresh ? unitsResult.units : null;
  const unitsLoading = Boolean(unitsKey) && !unitsFresh;
  const unitsError = unitsFresh ? unitsResult.error : '';

  const resolvedUnitKey = units
    ? (unitKey && units.some((unit) => unit.key === unitKey) ? unitKey : (units[0]?.key || ''))
    : (unitKey || '');
  const resultsKey = scopeReady && resolvedUnitKey
    ? [classId, subjectId, academicYear || '', resolvedUnitKey].join(':')
    : '';

  useEffect(() => {
    if (!resultsKey) return undefined;
    let cancelled = false;

    curriculumLoopService
      .getUnitResults({ classId, subjectId, academicYear, unitKey: resolvedUnitKey })
      .then((data) => {
        if (cancelled) return;
        setResultsResult({ key: resultsKey, data, error: '' });
      })
      .catch((error) => {
        if (cancelled) return;
        setResultsResult({ key: resultsKey, data: null, error: messageOf(error, loadFailedText) });
      });

    return () => {
      cancelled = true;
    };
  }, [resultsKey, refreshToken, classId, subjectId, academicYear, resolvedUnitKey, loadFailedText]);

  const resultsFresh = Boolean(resultsKey) && resultsResult.key === resultsKey;

  const refresh = useCallback(() => setRefreshToken((value) => value + 1), []);

  return {
    scopeReady,
    units,
    unitsLoading,
    unitsError,
    resolvedUnitKey,
    results: resultsFresh ? resultsResult.data : null,
    resultsLoading: Boolean(resultsKey) && !resultsFresh,
    resultsError: resultsFresh ? resultsResult.error : '',
    refresh
  };
};

export default useUnitResults;
