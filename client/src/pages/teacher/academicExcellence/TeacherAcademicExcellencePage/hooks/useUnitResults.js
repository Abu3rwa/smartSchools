import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import curriculumLoopService from '../../../../../services/curriculumLoopService';
import { recallRecent, rememberRecent } from '../../../../../services/recentCurriculumResults';
import { selectUser } from '../../../../../store/slices/authSlice';
import { openResults } from '../utils/openResults';
import { ALL_STANDARDS_KEY } from '../utils/unitResultsPresentation';

const messageOf = (error, fallback) => (error ? error.response?.data?.message || fallback : '');

const resultsKeyOf = ({ unitsKey, viewSources, viewPeriod }) => (
  unitsKey ? [unitsKey, ALL_STANDARDS_KEY, viewSources || '', viewPeriod].join(':') : ''
);

/**
 * The unit list for (class, subject, year) and the results on all standards.
 * They open together in one request; picking another period or number of
 * sources then loads only the results. Units and results keep their own error,
 * so a failed results load never renders as "no evidence".
 *
 * Results opened a few minutes ago are shown at once with `updating` on while
 * fresh ones load; if that load fails, its error replaces them.
 */
const useUnitResults = ({
  classId,
  subjectId,
  academicYear,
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

  const resultsKey = resultsKeyOf({ unitsKey, viewSources, viewPeriod });

  const resultsFresh = Boolean(resultsKey) && resultsResult.key === resultsKey;
  const recentResults = useMemo(() => recallRecent(user, resultsKey), [user, resultsKey]);

  // What the page shows right now, for requests that must not restart when it changes.
  const onScreen = useRef(null);
  useEffect(() => {
    onScreen.current = { user, viewSources, viewPeriod, unitsFresh, resultsKey };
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
      allStandards: true,
      sources: asked.viewSources,
      period: asked.viewPeriod
    })
      .then(({ results, resultsError, ...opened }) => {
        if (cancelled) return;
        const nextUnits = {
          units: Array.isArray(opened.units) ? opened.units : [],
          currentUnitKey: String(opened.currentUnitKey || ''),
          currentWeek: opened.currentWeek ?? null,
          mapId: opened.mapId || null
        };
        setUnitsResult({ key: unitsKey, data: nextUnits, error: null });
        rememberRecent(asked.user, unitsKey, nextUnits);

        const key = resultsKeyOf({ ...asked, unitsKey });
        if (results) rememberRecent(asked.user, key, results);
        // Another period was picked during a refresh; that one has its own request.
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
    curriculumLoopService.getClassResults(scope)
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
    currentWeek: unitsData?.currentWeek ?? null,
    mapId: unitsData?.mapId || null,
    results: resultsFresh ? resultsResult.data : recentResults,
    resultsLoading: Boolean(resultsKey) && !unitsError && !resultsFresh && !recentResults,
    updating: Boolean(resultsKey) && !unitsError && !resultsFresh && Boolean(recentResults),
    resultsError: resultsFresh ? messageOf(resultsResult.error, loadFailedText) : '',
    refresh
  };
};

export default useUnitResults;
