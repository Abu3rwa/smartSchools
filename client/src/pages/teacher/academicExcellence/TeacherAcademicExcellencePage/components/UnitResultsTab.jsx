import { useCallback, useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { selectCurrentAcademicYear } from '../../../../../store/slices/uiSlice';
import { selectUser, updateProfile } from '../../../../../store/slices/authSlice';
import useDebouncedValue from '../../../../../hooks/useDebouncedValue';
import useUnitResults from '../hooks/useUnitResults';
import useReteachCycles from '../hooks/useReteachCycles';
import useGridPreferences from '../hooks/useGridPreferences';
import useViewSources from '../hooks/useViewSources';
import useStandardHistory from '../hooks/useStandardHistory';
import ResultsToolbar from './ResultsToolbar';
import GridTools from './GridTools';
import ClassOverview from './ClassOverview';
import ResultsHeader from './ResultsHeader';
import MasteryGrid from './MasteryGrid';
import MasteryCardList from './MasteryCardList';
import CellDrawer from './CellDrawer';
import GridSkeleton from './GridSkeleton';
import ResponsesWorkspace from './ResponsesWorkspace';
import UnitSourcesList from './UnitSourcesList';
import LevelOverrideModal from './LevelOverrideModal';
import AiExplainModal from './AiExplainModal';
import SupportPromptModal from './SupportPromptModal';
import StandardPromptModal from './StandardPromptModal';
import CurriculumLoopGuideModal from '../../../../../components/curriculumLoop/CurriculumLoopGuideModal';
import UnitNarrativePanel from './UnitNarrativePanel';
import useRespond from '../../../../../components/curriculumLoop/respond/useRespond';
import {
  academicExcellenceLink,
  checkTarget,
  respondTarget,
  studentTarget
} from '../../../dashboard/TeacherDashboardPage/utils/improvementModel';
import {
  choiceToDecision,
  hasAnyEvidence,
  indexSummaries,
  levelBands,
  sourceKey,
  sourceLinkPayload
} from '../utils/unitResultsPresentation';
import { buildCsv, buildGridRows, latestResultDates, standardIdsWithResults } from '../utils/gridView';
import {
  buildQueueCards,
  buildRecheckUsage,
  indexCyclesByStandard,
  runningStage,
  selectBulkMoveOnCandidates,
  selectStartHere,
  studentsNeedingHelp
} from '../utils/decisionQueue';
import { classSummary, practiceOnlyStandardIds, reportedByStandard } from '../utils/classSummary';
import { homeUnitsOf, withUnitStandards } from '../utils/homeUnit';
import { withoutTarget } from '../utils/pageLink';
import { buildSinceLastLook } from '../utils/sinceLastLook';
import curriculumLoopService from '../../../../../services/curriculumLoopService';
import { copyPromptText } from '../utils/standardPrompt';
import { practiceNoteKey, practiceOf } from '../utils/skillpathPractice';

const ErrorState = ({ message, onRetry, t }) => (
  <div className="ae-state ae-state-error" role="alert">
    <p>{message || t('unitResults.loadFailed')}</p>
    <button type="button" className="teacher-ae-btn" onClick={onRetry}>{t('unitResults.retry')}</button>
  </div>
);

const EmptyState = ({ title, hint, action }) => (
  <div className="ae-state">
    <p className="ae-state-title">{title}</p>
    {hint && <p className="ae-state-hint">{hint}</p>}
    {action}
  </div>
);

const useIsNarrow = () => {
  const [narrow, setNarrow] = useState(
    () => typeof window !== 'undefined'
      && typeof window.matchMedia === 'function'
      && window.matchMedia('(max-width: 768px)').matches
  );

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return undefined;
    const query = window.matchMedia('(max-width: 768px)');
    const onChange = (event) => setNarrow(event.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);

  return narrow;
};

const UnitResultsTab = ({
  classId,
  subjectId,
  classOptions,
  subjectOptions,
  onSelectClass,
  onSelectSubject,
  firstView,
  initialStandardId = '',
  initialStudentId = '',
  academicYear = '',
  classesLoading = false
}) => {
  const { t, i18n } = useTranslation('curriculumLoop');
  const [, setSearchParams] = useSearchParams();
  const currentYear = useSelector(selectCurrentAcademicYear);
  const user = useSelector(selectUser);
  const dispatch = useDispatch();
  const effectiveYear = academicYear || currentYear;
  const aiExplainOn = Boolean(user?.uiPreferences?.academicExcellenceAiExplain);
  const narrativePolishOn = Boolean(user?.uiPreferences?.academicExcellenceNarrativePolish);
  const narrativeLang = i18n.language === 'ar' ? 'ar' : 'en';
  const narrow = useIsNarrow();
  const scopeKey = `${classId || ''}:${subjectId || ''}`;
  const { viewSources, setViewSources } = useViewSources(user?.id || user?._id || '');
  // Empty until the teacher picks one, so the school's default applies.
  const [viewPeriod, setViewPeriod] = useState(firstView.period);

  const {
    units,
    unitsLoading,
    unitsError,
    currentUnitKey,
    currentWeek,
    mapId,
    results: classResults,
    resultsLoading,
    updating,
    resultsError,
    refresh
  } = useUnitResults({
    classId,
    subjectId,
    academicYear: effectiveYear,
    viewSources,
    viewPeriod,
    unitsFailedText: t('unitResults.unitsFailed'),
    loadFailedText: t('unitResults.loadFailed')
  });

  const results = useMemo(() => withUnitStandards(classResults, units), [classResults, units]);
  const hasUnits = Boolean(units && units.length > 0);
  const noUnits = Boolean(units) && units.length === 0 && !unitsError;

  const [markingCurrent, setMarkingCurrent] = useState(false);
  const [levelMode, setLevelMode] = useState(firstView.mode);
  const [query, setQuery] = useState('');
  const debouncedQuery = useDebouncedValue(query, 400);
  const [needsSupportOnly, setNeedsSupportOnly] = useState(false);
  const [inSupportOnly, setInSupportOnly] = useState(false);
  const [statusFilter, setStatusFilter] = useState('all');
  const [sortKey, setSortKey] = useState('name');
  const { hiddenStrands, toggleStrand, showAllStrands } = useGridPreferences(user?.id || user?._id || '');
  const [focusMode, setFocusMode] = useState(false);
  const [responsesOpen, setResponsesOpen] = useState(false);
  const [responsesStandardId, setResponsesStandardId] = useState('');
  const [responsesPreferDetail, setResponsesPreferDetail] = useState(false);
  const [lastResponsesVisitAt, setLastResponsesVisitAt] = useState(null);
  const [bulkMoveOnBusy, setBulkMoveOnBusy] = useState(false);
  const [cellTarget, setCellTarget] = useState(null);
  const [drawerBusy, setDrawerBusy] = useState(false);
  const [drawerSaved, setDrawerSaved] = useState(false);
  const [evidenceBusyId, setEvidenceBusyId] = useState('');
  const [acceptAnswerBusy, setAcceptAnswerBusy] = useState(false);
  const [questionFlagBusyKey, setQuestionFlagBusyKey] = useState('');
  const [sourceLinkBusyKey, setSourceLinkBusyKey] = useState('');
  const [teacherCheckBusy, setTeacherCheckBusy] = useState(false);
  const [overrideTarget, setOverrideTarget] = useState(null);
  const [overrideBusy, setOverrideBusy] = useState(false);
  const [closingStandardId, setClosingStandardId] = useState('');
  const [recordingStandardId, setRecordingStandardId] = useState('');
  const [guideOpen, setGuideOpen] = useState(false);
  const [narrativeOpen, setNarrativeOpen] = useState(false);
  const [showEmptyStandards, setShowEmptyStandards] = useState(false);
  const [showPracticeOnly, setShowPracticeOnly] = useState(false);
  const [promptTarget, setPromptTarget] = useState(null);
  const [standardPromptTarget, setStandardPromptTarget] = useState(null);
  const [aiExplainBusy, setAiExplainBusy] = useState(false);
  const [explainTarget, setExplainTarget] = useState(null);

  const { cycles, cyclesError, creatingStandardId, ensureCycle, undoCycle, refresh: refreshCycles } = useReteachCycles({
    classId,
    subjectId,
    academicYear: effectiveYear,
    loaded: results?.cycles,
    loading: unitsLoading || resultsLoading
  });
  // A sent practice changes the rounds; the scores change once students answer.
  const { openRespond, respondUi } = useRespond({ onChanged: refreshCycles });

  useEffect(() => {
    setCellTarget(null);
    setResponsesOpen(false);
    setStandardPromptTarget(null);
    setNarrativeOpen(false);
  }, [scopeKey]);

  useEffect(() => {
    if (!focusMode) return undefined;
    document.body.classList.add('ae-focus-mode');
    const onKeyDown = (event) => {
      if (event.key === 'Escape' && !event.defaultPrevented) setFocusMode(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.classList.remove('ae-focus-mode');
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [focusMode]);

  useEffect(() => {
    setDrawerBusy(false);
    setDrawerSaved(false);
  }, [cellTarget]);

  // Current-status filters and sorts have no meaning in reported mode, so they
  // are reset rather than silently narrowing a grid whose controls are hidden.
  useEffect(() => {
    if (levelMode !== 'reported') return;
    setNeedsSupportOnly(false);
    setInSupportOnly(false);
    setStatusFilter('all');
    setSortKey((current) => (current === 'mastered' || current === 'support' ? 'name' : current));
  }, [levelMode]);

  const cycleByStandard = useMemo(() => indexCyclesByStandard(cycles), [cycles]);

  // Only open cycles are "in support". Each marked cell carries the student's
  // honest outcome for that standard; a null outcome means the counts could
  // not be computed and the marker uses the neutral "In support" label.
  const supportByCell = useMemo(() => {
    const map = new Map();
    for (const cycle of Array.isArray(cycles) ? cycles : []) {
      if (cycle?.status !== 'open') continue;
      const outcomeById = new Map(
        (cycle.outcomes?.students || []).map((student) => [String(student.studentId), student.outcome])
      );
      for (const studentId of Array.isArray(cycle.studentIds) ? cycle.studentIds : []) {
        map.set(`${studentId}:${cycle.standardId}`, {
          outcome: outcomeById.get(String(studentId)) || null
        });
      }
    }
    return map;
  }, [cycles]);

  const standards = useMemo(() => (Array.isArray(results?.standards) ? results.standards : []), [results]);
  const students = useMemo(() => (Array.isArray(results?.students) ? results.students : []), [results]);
  const cells = useMemo(() => (Array.isArray(results?.cells) ? results.cells : []), [results]);
  // A response is saved in a unit, so every standard brings its own.
  const homeUnits = useMemo(
    () => homeUnitsOf({ standards, units: units || [], currentUnitKey, currentWeek, cycles }),
    [standards, units, currentUnitKey, currentWeek, cycles]
  );
  const homeUnit = (standardId) => homeUnits.get(String(standardId)) || '';
  const sources = useMemo(() => (Array.isArray(results?.sources) ? results.sources : []), [results]);
  const summaryMap = useMemo(() => indexSummaries(results?.standardSummaries), [results]);
  const levelCount = Number(results?.policy?.levelCount) || 4;
  const hasEvidence = useMemo(() => hasAnyEvidence(cells), [cells]);
  const reassessmentCap = Number(results?.policy?.reassessment?.maxPerStandard) || 0;

  // Re-check use per standard from the cycles already loaded, capped by the
  // school's own policy. The server still enforces the cap when a re-check is
  // actually scheduled; this only keeps the card honest about the option.
  const recheckUsage = useMemo(
    () => buildRecheckUsage({ cycles, cap: reassessmentCap }),
    [cycles, reassessmentCap]
  );

  // "Since you last looked" over the engine's own cells and outcomes. The
  // previous visit time comes from the visit record made when this panel
  // opened; without one, only the current "ready to close" state shows.
  const sinceParts = useMemo(
    () => buildSinceLastLook({ cells, cycles, previousAt: lastResponsesVisitAt }).parts,
    [cells, cycles, lastResponsesVisitAt]
  );

  const hiddenSet = useMemo(() => new Set(hiddenStrands), [hiddenStrands]);
  const practiceOnlyIds = useMemo(() => practiceOnlyStandardIds(cells), [cells]);
  const hidePracticeOnly = levelMode === 'reported' && !showPracticeOnly;
  const practiceByCell = useMemo(() => new Map((results?.cells || [])
    .filter((cell) => cell.skillpath)
    .map((cell) => [`${cell.studentId}:${cell.standardId}`, practiceOf(cell)])), [results?.cells]);

  const gridModel = useMemo(() => buildGridRows({
    students,
    standards,
    cells,
    summaryMap,
    hiddenStrands: hiddenSet,
    statusFilter,
    needsSupportOnly,
    inSupportOnly,
    supportByCell,
    query: debouncedQuery,
    sortKey,
    hideEmpty: !showEmptyStandards,
    hiddenStandardIds: hidePracticeOnly ? practiceOnlyIds : undefined
  }), [
    students,
    standards,
    cells,
    summaryMap,
    hiddenSet,
    statusFilter,
    needsSupportOnly,
    inSupportOnly,
    supportByCell,
    debouncedQuery,
    sortKey,
    showEmptyStandards,
    hidePracticeOnly,
    practiceOnlyIds
  ]);

  // The whole class on all standards, whatever the grid is filtered to.
  const overview = useMemo(
    () => classSummary({ cells, mode: levelMode, levelCount, developingPercent: levelBands(results?.policy).developing }),
    [cells, levelMode, levelCount, results]
  );
  const reportedStats = useMemo(() => reportedByStandard(cells, levelCount), [cells, levelCount]);
  const lastResultDates = useMemo(() => latestResultDates(cells), [cells]);
  const emptyStandardCount = useMemo(() => {
    const withResults = standardIdsWithResults(cells);
    return standards.filter((standard) => !withResults.has(String(standard.id))).length;
  }, [cells, standards]);

  const cellIndex = useMemo(() => {
    const map = new Map();
    for (const cell of cells) {
      if (!cell) continue;
      map.set(`${cell.studentId}:${cell.standardId}`, cell);
    }
    return map;
  }, [cells]);
  const studentById = useMemo(
    () => new Map(students.map((student) => [String(student.id), student])),
    [students]
  );
  const standardById = useMemo(
    () => new Map(standards.map((standard) => [String(standard.id), standard])),
    [standards]
  );

  // One queue card per standard, in the engine's order. Lanes, the why line and
  // the bulk rule are pure presentation over the summaries and cycles already
  // loaded — no second computation of evidence.
  const queueCards = useMemo(
    () => buildQueueCards({
      standards,
      summaries: results?.standardSummaries,
      cyclesByStandard: cycleByStandard,
      reteach: results?.reteach,
      recheckUsageByStandard: recheckUsage
    }),
    [standards, results, cycleByStandard, recheckUsage]
  );
  const startHereItems = useMemo(() => selectStartHere(queueCards), [queueCards]);
  const bulkMoveOnCandidates = useMemo(
    () => selectBulkMoveOnCandidates({
      standards,
      summaries: results?.standardSummaries,
      cyclesByStandard: cycleByStandard
    }).filter(({ standard }) => homeUnits.get(String(standard.id))),
    [standards, results, cycleByStandard, homeUnits]
  );

  const drawerTarget = useMemo(() => {
    if (!cellTarget) return null;
    const student = studentById.get(cellTarget.studentId);
    const standard = standardById.get(cellTarget.standardId);
    if (!student || !standard) return null;
    return {
      student,
      standard,
      cell: cellIndex.get(`${cellTarget.studentId}:${cellTarget.standardId}`) || null,
      summary: summaryMap.get(standard.id) || null
    };
  }, [cellTarget, studentById, standardById, cellIndex, summaryMap]);

  // The panel moves through the students and standards the grid shows, in the
  // grid's own order and filters.
  const drawerStudentOrder = useMemo(
    () => gridModel.rows.map((row) => String(row.student.id)),
    [gridModel.rows]
  );
  const drawerStandardOrder = useMemo(
    () => gridModel.visibleStandards.map((standard) => String(standard.id)),
    [gridModel.visibleStandards]
  );
  const {
    entries: historyEntries,
    loading: historyLoading,
    error: historyError,
    reload: reloadHistory
  } = useStandardHistory({
    classId,
    subjectId,
    academicYear: effectiveYear,
    studentId: drawerTarget?.student?.id,
    standardId: drawerTarget?.standard?.id,
    period: results?.period || viewPeriod
  });

  const openCell = useCallback((studentId, standardId) => {
    setResponsesOpen(false);
    setCellTarget({ studentId: String(studentId), standardId: String(standardId) });
  }, []);

  // Closing hands focus back to the grid cell the panel was last showing, which
  // may differ from the one that opened it after moving between students.
  const closeDrawer = () => {
    if (drawerBusy) return;
    const closing = cellTarget;
    setCellTarget(null);
    if (!closing) return;
    window.setTimeout(() => {
      document
        .querySelector(`[data-student-id="${closing.studentId}"][data-standard-id="${closing.standardId}"]`)
        ?.focus?.();
    }, 0);
  };

  const openResponses = () => {
    setCellTarget(null);
    setResponsesStandardId('');
    setResponsesPreferDetail(false);
    setResponsesOpen(true);
  };

  const openStartHere = useCallback((standardId) => {
    setCellTarget(null);
    setResponsesStandardId(String(standardId));
    setResponsesPreferDetail(true);
    setResponsesOpen(true);
  }, []);

  // A link from the dashboard names a standard, and sometimes a student. It is
  // opened once, when its results are on screen, then leaves the address bar so
  // a refresh does not reopen it.
  useEffect(() => {
    if (!initialStandardId || standards.length === 0) return;
    if (standardById.has(initialStandardId)) {
      if (studentById.has(initialStudentId)) openCell(initialStudentId, initialStandardId);
      else openStartHere(initialStandardId);
    }
    setSearchParams(withoutTarget, { replace: true });
  }, [
    initialStandardId,
    initialStudentId,
    standards,
    standardById,
    studentById,
    openCell,
    openStartHere,
    setSearchParams
  ]);

  // A refresh can drop the standard on screen; fall back to the
  // first one instead of showing an empty panel.
  useEffect(() => {
    if (!responsesOpen || standards.length === 0) return;
    const valid = standards.some((standard) => String(standard.id) === String(responsesStandardId));
    if (!valid) setResponsesStandardId(String(standards[0].id));
  }, [responsesOpen, responsesStandardId, standards]);

  // The queue's "last looked" marker: recorded when the panel opens, used on
  // the next visit. A failed record simply leaves the line out; it never
  // blocks the panel or reports a time that was not stored.
  useEffect(() => {
    if (!responsesOpen) return undefined;
    let cancelled = false;
    setLastResponsesVisitAt(null);
    curriculumLoopService
      .recordResponsesVisit({
        classId,
        subjectId,
        academicYear: effectiveYear
      })
      .then((data) => {
        if (!cancelled) setLastResponsesVisitAt(data?.previousAt || null);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [responsesOpen, classId, subjectId, effectiveYear]);

  const toggleAiExplain = async (next) => {
    if (aiExplainBusy) return;
    setAiExplainBusy(true);
    try {
      const result = await dispatch(updateProfile({ uiPreferences: { academicExcellenceAiExplain: next } }));
      if (updateProfile.rejected.match(result)) throw new Error('saveFailed');
    } catch {
      toast.error(t('aiExplain.saveFailed'));
    } finally {
      setAiExplainBusy(false);
    }
  };

  const openExplain = (standard) => {
    setExplainTarget({
      standardId: standard.id,
      standardCode: standard.code,
      standardName: standard.name,
      classId,
      subjectId,
      academicYear: effectiveYear,
      unitKey: homeUnit(standard.id)
    });
  };

  // The response windows read the same shape on the dashboard and here.
  const entry = {
    classId,
    className: classOptions.find((option) => String(option.id) === String(classId))?.name || '',
    subjectId,
    subjectName: subjectOptions.find((option) => String(option.id) === String(subjectId))?.name || '',
    students,
    standards,
    standardSummaries: results?.standardSummaries || [],
    cycles: Array.isArray(cycles) ? cycles : []
  };
  const entryFor = (standardId) => ({ ...entry, unitKey: homeUnit(standardId) });

  const respond = (kind, standard, summary, onlyStudentIds) => {
    const need = studentsNeedingHelp({ summary, cycles: entry.cycles, standardId: standard.id });
    const inNeed = [...need.again, ...need.uncovered];
    const openRound = cycleByStandard.get(String(standard.id));
    const target = respondTarget({
      entry: entryFor(standard.id),
      standardId: standard.id,
      title: standard.name || standard.code,
      decision: summary?.decision,
      assessOthersFirst: summary?.assessOthersFirst,
      studentIds: onlyStudentIds || (inNeed.length > 0 ? inNeed : (summary?.notYetStudentIds || []))
    }, effectiveYear);
    setCellTarget(null);
    openRespond(kind, {
      ...target,
      roundId: openRound?.status === 'open' ? openRound.id : undefined,
      returnTo: academicExcellenceLink({ entry, standardId: standard.id })
    });
  };

  const openStudentHelp = (studentId) => {
    const target = studentTarget({ entry, studentId }, effectiveYear);
    openRespond('student', {
      ...target,
      needs: target.needs.map((need) => ({ ...need, unitKey: homeUnit(need.standardId) }))
    });
  };

  // Only a round that gave practice can get a quick check, and only once.
  const quickCheckFor = (cycle) => {
    const types = (cycle?.actions || []).map((action) => action.type);
    if (cycle?.status !== 'open' || !types.includes('practice') || types.includes('recheck')) return undefined;
    if (!homeUnit(cycle.standardId)) return undefined;
    return () => {
      setCellTarget(null);
      openRespond('check', checkTarget({ entry: entryFor(cycle.standardId), cycleId: cycle.id }, effectiveYear));
    };
  };

  const openPrompt = (standard, summary) => {
    const cycle = cycleByStandard.get(String(standard.id));
    setCellTarget(null);
    if (cycle?.status === 'open') {
      setPromptTarget({ cycleId: cycle.id, standardCode: standard.code, standardName: standard.name });
      return;
    }
    setStandardPromptTarget({ standard, group: 'not_yet', count: Number(summary?.notYet) || 0 });
  };

  const recordDecision = async (standard, summary, choice, studentIds, note = '', followUpDate = '') => {
    const unitKey = homeUnit(standard.id);
    if (!unitKey) return false;
    const ids = Array.isArray(studentIds) ? studentIds : [];
    const decision = choiceToDecision(choice, ids.length);
    if (!decision) return false;
    setRecordingStandardId(String(standard.id));
    try {
      await ensureCycle({ unitKey, standard, summary, decision, studentIds: ids, note, followUpDate });
      toast.success(t('unitResults.decisions.recorded'));
      refreshCycles();
      return true;
    } catch (error) {
      toast.error(error?.response?.data?.message || t('unitResults.decisions.recordFailed'));
      return false;
    } finally {
      setRecordingStandardId('');
    }
  };

  const undoDecision = async (cycle) => {
    if (!cycle?.id) return;
    setRecordingStandardId(String(cycle.standardId));
    try {
      await undoCycle({ cycleId: cycle.id });
      toast.success(t('responses.actions.undone'));
      refreshCycles();
    } catch (error) {
      toast.error(error?.response?.data?.message || t('responses.actions.undoFailed'));
    } finally {
      setRecordingStandardId('');
    }
  };

  const closeCycleRound = async (cycle) => {
    if (!cycle?.id || closingStandardId) return;
    setClosingStandardId(String(cycle.standardId));
    try {
      await curriculumLoopService.closeReteachCycle({ cycleId: cycle.id });
      toast.success(t('unitResults.cycle.closed'));
      refreshCycles();
    } catch {
      toast.error(t('unitResults.cycle.closeFailed'));
    } finally {
      setClosingStandardId('');
    }
  };

  // Bulk move-on records the same move_on response the card records, one
  // standard at a time, only for standards the queue rule already cleared.
  const recordBulkMoveOn = async () => {
    if (bulkMoveOnBusy || bulkMoveOnCandidates.length === 0) return;
    setBulkMoveOnBusy(true);
    let saved = 0;
    for (const candidate of bulkMoveOnCandidates) {
      try {
        await ensureCycle({
          unitKey: homeUnit(candidate.standard.id),
          standard: candidate.standard,
          summary: candidate.summary,
          decision: 'move_on',
          studentIds: []
        });
        saved += 1;
      } catch {
        // The count in the toast stays honest about failures.
      }
    }
    setBulkMoveOnBusy(false);
    if (saved > 0) {
      toast.success(t('responses.bulkMoveOn.recorded', { n: saved }));
      refreshCycles();
    }
    if (saved < bulkMoveOnCandidates.length) {
      toast.error(t('responses.bulkMoveOn.partial'));
    }
  };

  const recordFromDrawer = async (choice) => {
    if (!drawerTarget || drawerBusy) return;
    setDrawerBusy(true);
    // The drawer is about one student: both "Move on" and "Support" apply to
    // that student only, so a running round for the others keeps going.
    const ids = [drawerTarget.student.id];
    const saved = await recordDecision(drawerTarget.standard, drawerTarget.summary, choice, ids);
    setDrawerBusy(false);
    if (saved) setDrawerSaved(true);
  };

  // One answer set out of the counts, with the teacher's reason. The engine
  // recomputes without it; the history keeps the greyed record for undo.
  const setAsideEntry = async (entry, reason) => {
    if (!drawerTarget || evidenceBusyId) return;
    setEvidenceBusyId(entry.id);
    try {
      await curriculumLoopService.setAsideStandardEvidence({
        classId,
        subjectId,
        academicYear: effectiveYear,
        payload: {
          studentId: entry.studentId,
          standardId: entry.standardId,
          sourceType: entry.sourceType,
          sourceId: entry.sourceId,
          sourceTitle: entry.sourceTitle || '',
          evidenceDate: entry.date || undefined,
          percent: entry.percent ?? undefined,
          reason
        }
      });
      toast.success(t('responses.setAside.done'));
      reloadHistory();
      refresh();
    } catch (error) {
      toast.error(error?.response?.data?.message || t('responses.setAside.failed'));
      throw error;
    } finally {
      setEvidenceBusyId('');
    }
  };

  // Copy AI prompt from the student drawer: builds the prompt for one of the
  // standard's groups (the server picks the students) in the screen's
  // language and copies it. Returns the text too, so the drawer can show it
  // when the browser refuses to copy.
  const copyDrawerPrompt = async (group, kind) => {
    if (!drawerTarget) return { copied: false, text: '' };
    const data = await curriculumLoopService.getStandardPrompt({
      classId,
      subjectId,
      academicYear: effectiveYear,
      unitKey: homeUnit(drawerTarget.standard.id) || undefined,
      standardId: drawerTarget.standard.id,
      group,
      kind,
      lang: String(i18n.language || '').startsWith('ar') ? 'ar' : 'en'
    });
    const text = data?.prompt || '';
    return { copied: await copyPromptText(text), text };
  };

  const undoSetAside = async (setAsideId) => {
    if (!setAsideId || evidenceBusyId) return;
    const busyKey = `set_aside:${setAsideId}`;
    setEvidenceBusyId(busyKey);
    try {
      await curriculumLoopService.restoreStandardEvidence({ id: setAsideId });
      toast.success(t('responses.setAside.undone'));
      reloadHistory();
      refresh();
    } catch (error) {
      toast.error(error?.response?.data?.message || t('responses.setAside.undoFailed'));
    } finally {
      setEvidenceBusyId('');
    }
  };

  const acceptAnswer = async (standard, item, answer) => {
    if (acceptAnswerBusy) return;
    setAcceptAnswerBusy(true);
    try {
      const result = await curriculumLoopService.acceptStandardAnswer({
        classId,
        subjectId,
        academicYear: effectiveYear,
        standardId: standard.id,
        questionKey: item.questionKey,
        questionText: item.questionText || '',
        answer
      });
      const updated = Number(result?.updated) || 0;
      if (updated > 0) {
        toast.success(t('unitResults.itemAnalysis.accept.done', { updated }));
        refresh();
      } else {
        toast.error(t('unitResults.itemAnalysis.accept.none'));
      }
    } catch (error) {
      toast.error(error?.response?.data?.message || t('unitResults.itemAnalysis.accept.failed'));
    } finally {
      setAcceptAnswerBusy(false);
    }
  };

  const flagQuestion = async (standard, item) => {
    if (questionFlagBusyKey) return;
    setQuestionFlagBusyKey(`flag:${item.questionKey}`);
    try {
      await curriculumLoopService.flagStandardQuestion({
        classId,
        subjectId,
        academicYear: effectiveYear,
        payload: {
          standardId: standard.id,
          questionKey: item.questionKey,
          questionText: item.questionText || ''
        }
      });
      toast.success(t('unitResults.itemAnalysis.flag.done'));
      refresh();
    } catch (error) {
      toast.error(error?.response?.data?.message || t('unitResults.itemAnalysis.flag.failed'));
      if (error?.response?.status === 409) refresh();
    } finally {
      setQuestionFlagBusyKey('');
    }
  };

  const unflagQuestion = async (standard, item) => {
    if (questionFlagBusyKey || !item?.flagId) return;
    setQuestionFlagBusyKey(`unflag:${item.questionKey}`);
    try {
      await curriculumLoopService.unflagStandardQuestion({ id: item.flagId });
      toast.success(t('unitResults.itemAnalysis.flag.undone'));
      refresh();
    } catch (error) {
      toast.error(error?.response?.data?.message || t('unitResults.itemAnalysis.flag.unflagFailed'));
    } finally {
      setQuestionFlagBusyKey('');
    }
  };

  const linkSource = async (source, role, unitKey) => {
    const key = sourceKey(source);
    if (!unitKey || sourceLinkBusyKey) return;
    const payload = sourceLinkPayload(source, role);
    if (!payload) return;
    setSourceLinkBusyKey(key);
    try {
      await curriculumLoopService.linkUnitAssessment({
        classId,
        subjectId,
        academicYear: effectiveYear,
        unitKey,
        payload
      });
      toast.success(t('unitResults.sources.linkDone'));
      refresh();
    } catch (error) {
      toast.error(error?.response?.data?.message || t('unitResults.sources.linkFailed'));
      if (error?.response?.status === 409) refresh();
    } finally {
      setSourceLinkBusyKey('');
    }
  };

  const saveTeacherCheck = async ({ score, countsYear }) => {
    if (!drawerTarget || teacherCheckBusy) return;
    setTeacherCheckBusy(true);
    try {
      await curriculumLoopService.saveTeacherCheck({
        classId,
        subjectId,
        academicYear: effectiveYear,
        payload: {
          studentId: drawerTarget.student.id,
          standardId: drawerTarget.standard.id,
          score,
          countsYear
        }
      });
      toast.success(t('responses.teacherCheck.saved'));
      reloadHistory();
      refresh();
    } catch (error) {
      toast.error(error?.response?.data?.message || t('responses.teacherCheck.failed'));
    } finally {
      setTeacherCheckBusy(false);
    }
  };

  const openOverride = () => {
    if (!drawerTarget) return;
    const reported = drawerTarget.cell?.reported || null;
    setOverrideTarget({
      studentId: drawerTarget.student.id,
      studentName: drawerTarget.student.name || drawerTarget.student.id,
      standardId: drawerTarget.standard.id,
      standardCode: drawerTarget.standard.code,
      standardName: drawerTarget.standard.name,
      reported,
      computedLevel: reported && !reported.overridden ? reported.level : null
    });
  };

  const requestOverride = async (path) => {
    if (!overrideTarget || overrideBusy) return;
    setOverrideBusy(true);
    try {
      await path();
      setOverrideTarget(null);
      toast.success(t('unitResults.override.saved'));
      refresh();
    } catch (error) {
      toast.error(error?.response?.data?.message || t('unitResults.override.saveFailed'));
    } finally {
      setOverrideBusy(false);
    }
  };

  const saveOverride = ({ level, reason }) => requestOverride(() => curriculumLoopService.setLevelOverride({
    classId,
    subjectId,
    academicYear: effectiveYear,
    standardId: overrideTarget.standardId,
    studentId: overrideTarget.studentId,
    level,
    reason
  }));

  const clearOverride = () => requestOverride(() => curriculumLoopService.clearLevelOverride({
    classId,
    subjectId,
    academicYear: effectiveYear,
    standardId: overrideTarget.standardId,
    studentId: overrideTarget.studentId
  }));

  const markCurrentUnit = async (unitKey) => {
    if (!mapId || !unitKey || markingCurrent) return;
    setMarkingCurrent(true);
    try {
      await curriculumLoopService.setCurrentUnit({ mapId, unitKey });
      toast.success(t('unitResults.filters.markedCurrent'));
      refresh();
    } catch {
      toast.error(t('unitResults.filters.markCurrentFailed'));
    } finally {
      setMarkingCurrent(false);
    }
  };

  const exportCsv = () => {
    const levelLabels = {
      met: t('unitResults.levels.met'),
      not_yet: t('unitResults.levels.notYet'),
      approaching: t('unitResults.levels.approaching'),
      insufficient: t('unitResults.levels.insufficient'),
      no_evidence: t('unitResults.levels.noEvidence')
    };
    const csv = buildCsv({ standards: gridModel.visibleStandards, rows: gridModel.rows, levelLabels });
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `academic-excellence-all-standards-${effectiveYear || ''}.csv`.replace(/[^\w.-]+/g, '-');
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const drawerHasUnit = Boolean(drawerTarget && homeUnit(drawerTarget.standard.id));
  const noUnitText = t(hasUnits ? 'unitResults.all.recordHint' : 'unitResults.all.recordHintNoUnit');

  const showGrid = Boolean(results) && !unitsError && !resultsError;
  const showSkeleton = !unitsError && !resultsError
    && (unitsLoading || (resultsLoading && !results));
  const showOverview = showGrid && hasEvidence && standards.length > 0 && students.length > 0;

  const renderContent = () => {
    // A link can name a class this teacher does not have; the class list settles that first.
    if (classesLoading && (unitsError || resultsError)) return <GridSkeleton t={t} />;
    if (unitsError) return <ErrorState message={unitsError} onRetry={refresh} t={t} />;
    if (resultsError) return <ErrorState message={resultsError} onRetry={refresh} t={t} />;
    if (showSkeleton) return <GridSkeleton t={t} />;
    if (!results) return null;

    if (standards.length === 0) {
      return (
        <EmptyState
          title={t('unitResults.all.empty')}
          hint={t(noUnits ? 'unitResults.all.noMapHint' : 'unitResults.all.emptyHint')}
        />
      );
    }
    if (students.length === 0) {
      return <EmptyState title={t('unitResults.studentsEmpty')} hint={t('unitResults.studentsEmptyHint')} />;
    }
    if (!hasAnyEvidence(cells)) {
      return (
        <>
          <EmptyState title={t('unitResults.all.empty')} hint={t('unitResults.all.emptyHint')} />
          {sources.length > 0 && (
            <div className="ae-state-sources">
              <UnitSourcesList
                sources={sources}
                standards={standards}
                language={i18n.language}
                units={units || []}
                currentUnitKey={currentUnitKey}
                busyKey={sourceLinkBusyKey}
                onLinkSource={linkSource}
                t={t}
              />
            </div>
          )}
        </>
      );
    }
    if (hidePracticeOnly && overview.total === 0) {
      return <EmptyState title={t('unitResults.overview.reported.none')} hint={t('unitResults.overview.reported.noneHint')} />;
    }
    if (gridModel.visibleStandards.length === 0) {
      return (
        <EmptyState
          title={t('unitResults.tools.noColumns')}
          hint={t('unitResults.tools.noColumnsHint')}
          action={(
            <button type="button" className="teacher-ae-btn" onClick={showAllStrands}>
              {t('unitResults.tools.showAllStrands')}
            </button>
          )}
        />
      );
    }

    const table = narrow ? (
      <MasteryCardList
        rows={gridModel.rows}
        standards={gridModel.visibleStandards}
        mode={levelMode}
        levelCount={levelCount}
        policy={results?.policy}
        developingPercent={levelBands(results?.policy).developing}
        teachingStatus={results?.teachingStatus || null}
        language={i18n.language}
        t={t}
        onOpenCell={openCell}
        onOpenStudent={hasUnits ? openStudentHelp : undefined}
      />
    ) : (
      <MasteryGrid
        visibleStrands={gridModel.visibleStrands}
        visibleStandards={gridModel.visibleStandards}
        rows={gridModel.rows}
        standardsWithStats={gridModel.standardsWithStats}
        reportedStats={reportedStats}
        mode={levelMode}
        levelCount={levelCount}
        policy={results?.policy}
        developingPercent={levelBands(results?.policy).developing}
        teachingStatus={results?.teachingStatus || null}
        t={t}
        onOpenCell={openCell}
        onToggleStrand={toggleStrand}
        onOpenStandard={openStartHere}
        onOpenStudent={hasUnits ? openStudentHelp : undefined}
        lastResultDates={lastResultDates}
        language={i18n.language}
      />
    );
    return (
      <>
        {table}
        <p className="ae-practice-note">{t(practiceNoteKey(results?.teachingStatus))}</p>
      </>
    );
  };

  return (
    <div className="ae-page">
      <ResultsToolbar
        t={t}
        title={t('unitResults.all.title')}
        classOptions={classOptions}
        subjectOptions={subjectOptions}
        selectedClassId={classId}
        selectedSubjectId={subjectId}
        onSelectClass={onSelectClass}
        onSelectSubject={onSelectSubject}
      >
        <GridTools
          t={t}
          mode={levelMode}
          showMode={Boolean(results)}
          period={results?.period || 'full_year'}
          onPeriodChange={setViewPeriod}
          onResponses={openResponses}
          responsesDisabled={!showGrid || gridModel.rows.length === 0}
          onSummaryList={hasUnits ? () => setNarrativeOpen(true) : undefined}
          currentUnit={hasUnits && mapId ? {
            units,
            unitKey: currentUnitKey,
            busy: markingCurrent,
            onSet: markCurrentUnit
          } : null}
          onRefresh={refresh}
          refreshing={unitsLoading || resultsLoading || updating}
          onGuide={() => setGuideOpen(true)}
          focusMode={focusMode}
          onToggleFocus={() => setFocusMode((value) => !value)}
          query={query}
          onQueryChange={setQuery}
          needsSupportOnly={needsSupportOnly}
          onToggleNeedsSupport={() => setNeedsSupportOnly((value) => !value)}
          inSupportOnly={inSupportOnly}
          onToggleInSupport={() => setInSupportOnly((value) => !value)}
          statusFilter={statusFilter}
          onStatusFilter={setStatusFilter}
          sortKey={sortKey}
          onSortChange={setSortKey}
          allStrands={gridModel.allStrands}
          hiddenStrands={hiddenStrands}
          onToggleStrand={toggleStrand}
          onShowAllStrands={showAllStrands}
          onExport={exportCsv}
          onPrint={() => window.print()}
          actionsDisabled={!showGrid || gridModel.visibleStandards.length === 0}
          policy={results?.policy}
          teachingStatus={results?.teachingStatus || null}
          onViewSourcesChange={setViewSources}
        />
      </ResultsToolbar>

      {showOverview && (
        <ClassOverview
          t={t}
          mode={levelMode}
          levelCount={levelCount}
          summary={overview}
          startHere={startHereItems}
          hint={t(narrow ? 'unitResults.decisions.hintNarrow' : 'unitResults.decisions.hintLine')}
          onOpenStandard={openStartHere}
        />
      )}

      <section className="ae-surface" aria-busy={updating}>
        <p className="ae-updating-note" role="status">{updating ? t('unitResults.updating') : ''}</p>
        {showOverview && (
          <ResultsHeader
            t={t}
            mode={levelMode}
            onModeChange={setLevelMode}
            policy={results.policy}
            practiceOnly={{
              count: levelMode === 'reported' ? practiceOnlyIds.size : 0,
              shown: showPracticeOnly,
              onToggle: () => setShowPracticeOnly((value) => !value)
            }}
            empty={{
              count: emptyStandardCount,
              shown: showEmptyStandards,
              onToggle: () => setShowEmptyStandards((value) => !value)
            }}
          />
        )}
        <div className="ae-grid-region">
          {renderContent()}
        </div>
      </section>

      <CellDrawer
        target={drawerTarget}
        supportStage={drawerTarget ? runningStage(cycleByStandard.get(String(drawerTarget.standard.id))) : ''}
        mode={levelMode}
        levelCount={levelCount}
        policy={results?.policy}
        t={t}
        language={i18n.language}
        canDecide={drawerHasUnit}
        unitNote={drawerTarget && !drawerHasUnit ? noUnitText : ''}
        canOverride
        busy={drawerBusy}
        savedChoice={drawerSaved}
        history={historyEntries}
        historyLoading={historyLoading}
        historyError={historyError}
        onRetryHistory={reloadHistory}
        studentOrder={drawerStudentOrder}
        standardOrder={drawerStandardOrder}
        onNavigate={openCell}
        canManageEvidence
        evidenceBusyId={evidenceBusyId}
        flagBusyKey={questionFlagBusyKey}
        onFlagQuestion={flagQuestion}
        onSetAside={setAsideEntry}
        onUndoSetAside={undoSetAside}
        onTeacherCheck={saveTeacherCheck}
        teacherCheckBusy={teacherCheckBusy}
        onRecord={recordFromDrawer}
        onGivePractice={drawerTarget
          ? (studentId) => respond('practice', drawerTarget.standard, drawerTarget.summary, [studentId])
          : undefined}
        onTeachAgain={drawerTarget
          ? (studentId) => respond('teach', drawerTarget.standard, drawerTarget.summary, [studentId])
          : undefined}
        onQuickCheck={drawerTarget
          ? quickCheckFor(cycleByStandard.get(String(drawerTarget.standard.id)))
          : undefined}
        onCopyPrompt={drawerTarget
          ? () => { if (!drawerBusy) openPrompt(drawerTarget.standard, drawerTarget.summary); }
          : undefined}
        onCopyStandardPrompt={drawerTarget ? copyDrawerPrompt : undefined}
        teachingSettings={results?.teachingStatus || null}
        onOverride={levelMode === 'reported' ? openOverride : undefined}
        onClose={closeDrawer}
      />

      {responsesOpen && (
        <ResponsesWorkspace
          open
          staleWeeks={results?.teachingStatus?.staleWeeks}
          narrow={narrow}
          cards={queueCards}
          students={students}
          practiceFor={(studentId, standardId) => practiceByCell.get(`${studentId}:${standardId}`)}
          units={units || []}
          currentUnitKey={currentUnitKey}
          homeUnits={homeUnits}
          noUnitText={noUnitText}
          loading={resultsLoading && !results}
          error={resultsError || ''}
          onRetry={refresh}
          cyclesError={Boolean(cyclesError)}
          activeStandardId={responsesStandardId}
          preferDetail={responsesPreferDetail}
          onSelectStandard={setResponsesStandardId}
          onClose={() => setResponsesOpen(false)}
          busyStandardId={recordingStandardId || creatingStandardId}
          closingStandardId={closingStandardId}
          onDecide={recordDecision}
          onUndo={undoDecision}
          onCloseCycle={closeCycleRound}
          onExplain={aiExplainOn ? openExplain : undefined}
          onRespond={respond}
          quickCheckFor={quickCheckFor}
          onCopyPrompt={openPrompt}
          lastResultDates={lastResultDates}
          onCopyStandardPrompt={(standard, group, count) => setStandardPromptTarget({ standard, group, count })}
          onAcceptAnswer={acceptAnswer}
          onOpenStudent={openCell}
          onFlagQuestion={flagQuestion}
          onUnflagQuestion={unflagQuestion}
          questionFlagBusyKey={questionFlagBusyKey}
          bulkCandidates={bulkMoveOnCandidates}
          onBulkMoveOn={recordBulkMoveOn}
          bulkBusy={bulkMoveOnBusy}
          aiExplainOn={aiExplainOn}
          aiExplainBusy={aiExplainBusy}
          onToggleAiExplain={toggleAiExplain}
          previousVisitAt={lastResponsesVisitAt}
          sinceParts={sinceParts}
          sources={sources}
          standards={standards}
          onLinkSource={linkSource}
          linkSourceBusyKey={sourceLinkBusyKey}
          t={t}
        />
      )}

      {explainTarget && (
        <AiExplainModal
          key={`${explainTarget.standardId}:${explainTarget.unitKey}`}
          target={explainTarget}
          t={t}
          onClose={() => setExplainTarget(null)}
        />
      )}

      {respondUi}

      {overrideTarget && (
        <LevelOverrideModal
          target={overrideTarget}
          levelCount={levelCount}
          t={t}
          busy={overrideBusy}
          onSave={saveOverride}
          onClear={clearOverride}
          onClose={() => { if (!overrideBusy) setOverrideTarget(null); }}
        />
      )}

      {standardPromptTarget && (
        <StandardPromptModal
          key={`${standardPromptTarget.standard.id}:${standardPromptTarget.group}`}
          target={standardPromptTarget}
          scope={{
            classId,
            subjectId,
            academicYear: effectiveYear,
            unitKey: homeUnit(standardPromptTarget.standard.id) || undefined
          }}
          t={t}
          onClose={() => setStandardPromptTarget(null)}
        />
      )}

      {promptTarget && (
        <SupportPromptModal
          key={promptTarget.cycleId}
          target={promptTarget}
          students={students}
          t={t}
          onClose={() => setPromptTarget(null)}
        />
      )}

      {narrativeOpen && <UnitNarrativePanel
        open
        t={t}
        lang={narrativeLang}
        classId={classId}
        subjectId={subjectId}
        academicYear={effectiveYear}
        units={units || []}
        currentUnitKey={currentUnitKey}
        polishOn={narrativePolishOn}
        onTogglePolish={(value) => dispatch(updateProfile({
          uiPreferences: { academicExcellenceNarrativePolish: value }
        }))}
        onClose={() => setNarrativeOpen(false)}
      />}

      <CurriculumLoopGuideModal open={guideOpen} onClose={() => setGuideOpen(false)} />
    </div>
  );
};

export default UnitResultsTab;
