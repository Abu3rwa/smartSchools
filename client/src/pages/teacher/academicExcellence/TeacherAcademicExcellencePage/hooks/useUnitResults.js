import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import curriculumLoopService from '../../../../../services/curriculumLoopService';
import { recallRecent, rememberRecent } from '../../../../../services/recentCurriculumResults';
import { selectUser } from '../../../../../store/slices/authSlice';
import { openResults } from '../utils/openResults';
import { ALL_STANDARDS_KEY, resolveUnitSelection } from '../utils/unitResultsPresentation';

const messageOf = (error, fallback) => (error ? error.response?.data?.message || fallback : '');

const resultsKeyOf = ({ unitsKey, unitKey, allStandards, viewSources, viewPeriod }) => (
  unitsKey && (allStandards || unitKey)
    ? [unitsKey, allStandards ? ALL_STANDARDS_KEY : unitKey, viewSources || '', viewPeriod].join(':')
    : ''
);

/**
 * The unit list for (class, subject, year) and the results for the chosen
 * unit. They open together in one request; picking another unit, period or
 * number of sources then loads only its results. Units and results keep their
 * own error, so a failed results load never renders as "no evidence". When the
 * teacher has not chosen a unit the class's current unit is used, then the
 * first unit. With `allStandards` the results come from the class-level view.
 *
 * Results opened a few minutes ago are shown at once with `updating` on while
 * fresh ones load; if that load fails, its error replaces them.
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
  const user = useSelector(selectUser);
  const scopeReady = Boolean(classId && subjectId);
  const unitsKey = scopeReady ? [classId, subjectId, academicYear || ''].join(':') : '';

  const [refreshToken, setRefreshToken] = useState(0);
  const [unitsResult, setUnitsResult] = useState({ key: '', data: null, error: null });
  const [resultsResult, setResultsResult] = useState({ key: '', data: null, error: null });

  const unitsFresh = Boolean(unitsKey) && unitsResult.key === unitsKey;
  const recentUnits = useMemo(() => recallRecent(user, unitsKey), [user, unitsKey]);
  const unitsData = unitsFresh ? unitsResult.data : recentUnits;
  const unitsError = unitsFresh ? unitsResult.error : null;
  const units = unitsData?.units || null;
  const currentUnitKey = unitsData?.currentUnitKey || '';

  // A class with no unit map has no per-unit view; fall back to the
  // class-level standard results instead of showing nothing.
  const showAllStandards = allStandards || (Array.isArray(units) && units.length === 0);
  const resolvedUnitKey = units
    ? resolveUnitSelection({ requestedKey: unitKey, currentUnitKey, units })
    : (unitKey || '');
  const resultsKey = resultsKeyOf({
    unitsKey, unitKey: resolvedUnitKey, allStandards: showAllStandards, viewSources, viewPeriod
  });

  const resultsFresh = Boolean(resultsKey) && resultsResult.key === resultsKey;
  const recentResults = useMemo(() => recallRecent(user, resultsKey), [user, resultsKey]);

  // What the page shows right now, for requests that must not restart when it changes.
  const onScreen = useRef(null);
  useEffect(() => {
    onScreen.current = { user, unitKey, allStandards, viewSources, viewPeriod, unitsFresh, resultsKey };
  });

  useEffect(() => {
    if (!unitsKey) return undefined;
    let cancelled = false;
    const asked = onScreen.current;

    openResults({
      service: curriculumLoopService,
      classId,
      subjectId,
      academicYear,
      unitKey: asked.unitKey,
      allStandards: asked.allStandards,
      sources: asked.viewSources,
      period: asked.viewPeriod
    })
      .then(({ results, resultsError, unitKey: openedKey, ...opened }) => {
        if (cancelled) return;
        const nextUnits = {
          units: Array.isArray(opened.units) ? opened.units : [],
          currentUnitKey: String(opened.currentUnitKey || ''),
          mapId: opened.mapId || null
        };
        setUnitsResult({ key: unitsKey, data: nextUnits, error: null });
        rememberRecent(asked.user, unitsKey, nextUnits);

        const key = resultsKeyOf({
          ...asked,
          unitsKey,
          unitKey: openedKey,
          allStandards: asked.allStandards || nextUnits.units.length === 0
        });
        if (results) rememberRecent(asked.user, key, results);
        // Another unit was picked during a refresh; that one has its own request.
        if (onScreen.current.unitsFresh && onScreen.current.resultsKey !== key) return;
        setResultsResult({ key, data: results, error: resultsError });
      })
      .catch((error) => {
        if (cancelled) return;
        setUnitsResult({ key: unitsKey, data: null, error });
      });

    return () => {
      cancelled = true;
    };
  }, [unitsKey, refreshToken, classId, subjectId, academicYear]);

  useEffect(() => {
    if (!unitsFresh || unitsError || !resultsKey || resultsFresh) return undefined;
    let cancelled = false;
    const { user: askedBy } = onScreen.current;

    const scope = { classId, subjectId, academicYear, sources: viewSources, period: viewPeriod };
    const request = showAllStandards
      ? curriculumLoopService.getClassResults(scope)
      : curriculumLoopService.getUnitResults({ ...scope, unitKey: resolvedUnitKey });

    request
      .then((data) => {
        if (cancelled) return;
        rememberRecent(askedBy, resultsKey, data);
        setResultsResult({ key: resultsKey, data, error: null });
      })
      .catch((error) => {
        if (cancelled) return;
        setResultsResult({ key: resultsKey, data: null, error });
      });

    return () => {
      cancelled = true;
    };
  }, [
    unitsFresh,
    unitsError,
    resultsKey,
    resultsFresh,
    classId,
    subjectId,
    academicYear,
    resolvedUnitKey,
    showAllStandards,
    viewSources,
    viewPeriod
  ]);

  const refresh = useCallback(() => setRefreshToken((value) => value + 1), []);

  return {
    scopeReady,
    units,
    unitsLoading: Boolean(unitsKey) && !unitsFresh && !recentUnits,
    unitsError: messageOf(unitsError, unitsFailedText),
    currentUnitKey,
    mapId: unitsData?.mapId || null,
    resolvedUnitKey,
    allStandards: showAllStandards,
    results: resultsFresh ? resultsResult.data : recentResults,
    resultsLoading: Boolean(resultsKey) && !unitsError && !resultsFresh && !recentResults,
    updating: Boolean(resultsKey) && !unitsError && !resultsFresh && Boolean(recentResults),
    resultsError: resultsFresh ? messageOf(resultsResult.error, loadFailedText) : '',
    refresh
  };
};

export default useUnitResults;
