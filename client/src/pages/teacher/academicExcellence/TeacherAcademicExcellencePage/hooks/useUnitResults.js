import { useCallback, useEffect, useState } from 'react';
import curriculumLoopService from '../../../../../services/curriculumLoopService';
import { resolveUnitSelection } from '../utils/unitResultsPresentation';

const messageOf = (error, fallback) => error?.response?.data?.message || fallback;

/**
 * Loads the unit list for (class, subject, year) and the results for the
 * chosen unit. Unit and results requests keep their own loading/error state so
 * a failed results load never renders as "no evidence". When the teacher has
 * not chosen a unit the class's current unit is used, then the first unit.
 * With `allStandards` the results come from the class-level view instead.
 */
const useUnitResults = ({
  classId,
  subjectId,
  academicYear,
  unitKey,
  allStandards = false,
  viewSources = null,
  viewPeriod = '',
  unitsFailedText,
  loadFailedText
}) => {
  const scopeReady = Boolean(classId && subjectId);
  const unitsKey = scopeReady ? [classId, subjectId, academicYear || ''].join(':') : '';

  const [refreshToken, setRefreshToken] = useState(0);
  const [unitsResult, setUnitsResult] = useState({ key: '', units: null, currentUnitKey: '', mapId: null, error: '' });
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
          currentUnitKey: String(data?.currentUnitKey || ''),
          mapId: data?.mapId || null,
          error: ''
        });
      })
      .catch((error) => {
        if (cancelled) return;
        setUnitsResult({
          key: unitsKey,
          units: null,
          currentUnitKey: '',
          mapId: null,
          error: messageOf(error, unitsFailedText)
        });
      });

    return () => {
      cancelled = true;
    };
  }, [unitsKey, refreshToken, classId, subjectId, academicYear, unitsFailedText]);

  const unitsFresh = Boolean(unitsKey) && unitsResult.key === unitsKey;
  const units = unitsFresh ? unitsResult.units : null;
  const unitsLoading = Boolean(unitsKey) && !unitsFresh;
  const unitsError = unitsFresh ? unitsResult.error : '';
  const currentUnitKey = unitsFresh ? unitsResult.currentUnitKey : '';
  const mapId = unitsFresh ? unitsResult.mapId : null;

  // A class with no unit map has no per-unit view; fall back to the
  // class-level standard results instead of showing nothing.
  const showAllStandards = allStandards || (Array.isArray(units) && units.length === 0);

  const resolvedUnitKey = units
    ? resolveUnitSelection({ requestedKey: unitKey, currentUnitKey, units })
    : (unitKey || '');
  const resultsKey = scopeReady && (showAllStandards || resolvedUnitKey)
    ? [
      classId,
      subjectId,
      academicYear || '',
      showAllStandards ? '__all__' : resolvedUnitKey,
      viewSources || '',
      viewPeriod
    ].join(':')
    : '';

  useEffect(() => {
    if (!resultsKey) return undefined;
    let cancelled = false;

    const request = showAllStandards
      ? curriculumLoopService.getClassResults({ classId, subjectId, academicYear, sources: viewSources, period: viewPeriod })
      : curriculumLoopService.getUnitResults({
        classId,
        subjectId,
        academicYear,
        unitKey: resolvedUnitKey,
        sources: viewSources,
        period: viewPeriod
      });

    request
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
  }, [
    resultsKey,
    refreshToken,
    classId,
    subjectId,
    academicYear,
    resolvedUnitKey,
    showAllStandards,
    viewSources,
    viewPeriod,
    loadFailedText
  ]);

  const resultsFresh = Boolean(resultsKey) && resultsResult.key === resultsKey;

  const refresh = useCallback(() => setRefreshToken((value) => value + 1), []);

  return {
    scopeReady,
    units,
    unitsLoading,
    unitsError,
    currentUnitKey,
    mapId,
    resolvedUnitKey,
    allStandards: showAllStandards,
    results: resultsFresh ? resultsResult.data : null,
    resultsLoading: Boolean(resultsKey) && !resultsFresh,
    resultsError: resultsFresh ? resultsResult.error : '',
    refresh
  };
};

export default useUnitResults;
