import { useCallback, useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigate, useSearchParams } from 'react-router-dom';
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
import MasteryGrid from './MasteryGrid';
import MasteryCardList from './MasteryCardList';
import CellDrawer from './CellDrawer';
import GridSkeleton from './GridSkeleton';
import ResponsesWorkspace from './ResponsesWorkspace';
import UnitSourcesList from './UnitSourcesList';
import LevelOverrideModal from './LevelOverrideModal';
import AiExplainModal from './AiExplainModal';
import LiveGroupModal from './LiveGroupModal';
import SupportPackModal from './SupportPackModal';
import SupportDraftReviewModal from './SupportDraftReviewModal';
import {
  addableStudentIds,
  oneTapStateFor,
  supportDraftErrorKey,
  supportLessonPath
} from '../utils/oneTapSupport';
import SupportPromptModal from './SupportPromptModal';
import CurriculumLoopGuideModal from '../../../../../components/curriculumLoop/CurriculumLoopGuideModal';
import UnitNarrativePanel from './UnitNarrativePanel';
import {
  ALL_STANDARDS_KEY,
  choiceToDecision,
  hasAnyEvidence,
  indexSummaries,
  isAllStandards,
  levelBands,
  selectStartHere,
  sourceKey,
  sourceLinkPayload
} from '../utils/unitResultsPresentation';
import { buildCsv, buildGridRows } from '../utils/gridView';
import {
  buildQueueCards,
  buildRecheckUsage,
  selectBulkMoveOnCandidates
} from '../utils/decisionQueue';
import { buildSinceLastLook } from '../utils/sinceLastLook';
import { buildReteachAssignQuery, buildReteachLessonQuery } from '../../../../../utils/reteachPrefill';
import curriculumLoopService from '../../../../../services/curriculumLoopService';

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

const cycleRank = (cycle) => (cycle?.status === 'open' ? 2 : 1);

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
  initialUnitKey = '',
  academicYear = ''
}) => {
  const { t, i18n } = useTranslation('curriculumLoop');
  const navigate = useNavigate();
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

  const [selection, setSelection] = useState({
    scopeKey,
    unitKey: isAllStandards(initialUnitKey) ? '' : (initialUnitKey || ''),
    allStandards: isAllStandards(initialUnitKey)
  });

  // A pick only applies to the scope it was made in; a new class or subject
  // falls back to the incoming preference and then the class's current unit.
  const selectionApplies = selection.scopeKey === scopeKey;
  const pickedKey = selectionApplies ? selection.unitKey : (initialUnitKey || '');
  const preferredUnitKey = isAllStandards(pickedKey) ? '' : pickedKey;
  const { viewSources, setViewSources } = useViewSources(user?.id || user?._id || '');
  const userAllStandards = selectionApplies ? selection.allStandards : isAllStandards(initialUnitKey);

  const {
    units,
    unitsLoading,
    unitsError,
    currentUnitKey,
    mapId,
    resolvedUnitKey,
    allStandards,
    results,
    resultsLoading,
    resultsError,
    refresh
  } = useUnitResults({
    classId,
    subjectId,
    academicYear: effectiveYear,
    unitKey: preferredUnitKey,
    allStandards: userAllStandards,
    viewSources,
    unitsFailedText: t('unitResults.unitsFailed'),
    loadFailedText: t('unitResults.loadFailed')
  });

  const hasUnits = Boolean(units && units.length > 0);
  const noUnits = Boolean(units) && units.length === 0 && !unitsError;

  // Browser back/forward and a deep link update the unit on screen.
  useEffect(() => {
    if (!initialUnitKey) return;
    setSelection((previous) => {
      const nextAll = isAllStandards(initialUnitKey);
      if (
        previous.scopeKey === scopeKey
        && previous.allStandards === nextAll
        && (nextAll || previous.unitKey === initialUnitKey)
      ) {
        return previous;
      }
      return {
        scopeKey,
        unitKey: nextAll ? '' : initialUnitKey,
        allStandards: nextAll
      };
    });
  }, [initialUnitKey, scopeKey]);

  // The unit on screen is the shareable state; class/subject live in the page.
  useEffect(() => {
    const nextKey = allStandards ? ALL_STANDARDS_KEY : resolvedUnitKey;
    if (!nextKey) return;
    setSearchParams((previous) => {
      if (previous.get('unitKey') === nextKey) return previous;
      const next = new URLSearchParams(previous);
      next.set('unitKey', nextKey);
      return next;
    }, { replace: true });
  }, [allStandards, resolvedUnitKey, setSearchParams]);

  const [markingCurrent, setMarkingCurrent] = useState(false);
  const [levelMode, setLevelMode] = useState('current');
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
  const [packTarget, setPackTarget] = useState(null);
  const [promptTarget, setPromptTarget] = useState(null);
  const [aiExplainBusy, setAiExplainBusy] = useState(false);
  const [explainTarget, setExplainTarget] = useState(null);
  const [liveGroupTarget, setLiveGroupTarget] = useState(null);
  const [draftTarget, setDraftTarget] = useState(null);
  const [oneTapBusyStandardId, setOneTapBusyStandardId] = useState('');

  const { cycles, cyclesError, creatingStandardId, ensureCycle, undoCycle, refresh: refreshCycles } = useReteachCycles({
    classId,
    subjectId,
    academicYear: effectiveYear,
    unitKey: allStandards ? '' : resolvedUnitKey
  });

  useEffect(() => {
    setCellTarget(null);
    setResponsesOpen(false);
    setLiveGroupTarget(null);
    setDraftTarget(null);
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

  const cycleByStandard = useMemo(() => {
    const map = new Map();
    for (const cycle of Array.isArray(cycles) ? cycles : []) {
      if (!cycle || cycle.status === 'undone') continue;
      // Moving on (or extending) named students is a record for those
      // students only; it never stands for the whole standard's decision.
      if (
        (cycle.decision === 'move_on' || cycle.decision === 'extend')
        && Array.isArray(cycle.studentIds) && cycle.studentIds.length > 0
      ) continue;
      const key = String(cycle.standardId);
      const existing = map.get(key);
      if (
        !existing
        || cycleRank(cycle) > cycleRank(existing)
        || (cycleRank(cycle) === cycleRank(existing) && String(cycle.createdAt || '') > String(existing.createdAt || ''))
      ) {
        map.set(key, cycle);
      }
    }
    return map;
  }, [cycles]);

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

  // Summaries arrive pre-sorted (priority first, then most not yet). Show up to
  // three whose suggested response is more than "keep collecting evidence" and
  // that have enough assessed students to act on.
  const startHereItems = useMemo(
    () => selectStartHere(standards, results?.standardSummaries),
    [standards, results]
  );

  const hiddenSet = useMemo(() => new Set(hiddenStrands), [hiddenStrands]);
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
    sortKey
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
    sortKey
  ]);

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
  const bulkMoveOnCandidates = useMemo(
    () => selectBulkMoveOnCandidates({
      standards,
      summaries: results?.standardSummaries,
      cyclesByStandard: cycleByStandard
    }),
    [standards, results, cycleByStandard]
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

  const historyUnitKey = allStandards ? '' : resolvedUnitKey;
  const {
    entries: historyEntries,
    loading: historyLoading,
    error: historyError,
    reload: reloadHistory
  } = useStandardHistory({
    classId,
    subjectId,
    academicYear: effectiveYear,
    unitKey: historyUnitKey,
    studentId: drawerTarget?.student?.id,
    standardId: drawerTarget?.standard?.id
  });

  const openCell = useCallback((studentId, standardId) => {
    setResponsesOpen(false);
    setCellTarget({ studentId: String(studentId), standardId: String(standardId) });
  }, []);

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

  // A unit switch or refresh can drop the standard on screen; fall back to the
  // first one instead of showing an empty panel.
  useEffect(() => {
    if (!responsesOpen || standards.length === 0) return;
    const valid = standards.some((standard) => String(standard.id) === String(responsesStandardId));
    if (!valid) setResponsesStandardId(String(standards[0].id));
  }, [responsesOpen, responsesStandardId, standards]);

  // The queue's "last looked" marker: recorded when the panel opens, used on
  // the next visit. A failed record simply leaves the line out; it never
  // blocks the panel or reports a time that was not stored.
  const visitUnitKey = allStandards ? '' : resolvedUnitKey;
  useEffect(() => {
    if (!responsesOpen) return undefined;
    let cancelled = false;
    setLastResponsesVisitAt(null);
    curriculumLoopService
      .recordResponsesVisit({
        classId,
        subjectId,
        academicYear: effectiveYear,
        unitKey: visitUnitKey
      })
      .then((data) => {
        if (!cancelled) setLastResponsesVisitAt(data?.previousAt || null);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [responsesOpen, visitUnitKey, classId, subjectId, effectiveYear]);

  const openCycleThen = async (standard, summary, cycle, buildPath) => {
    try {
      const cycleRecord = await ensureCycle({
        standard,
        summary,
        decision: cycle?.decision,
        studentIds: cycle?.studentIds
      });
      navigate(buildPath(cycleRecord.id));
    } catch {
      toast.error(t('reteach.createFailed'));
    }
  };

  const openSupportPack = async (standard, summary, cycle, studentIds) => {
    const ids = Array.isArray(studentIds) && studentIds.length > 0
      ? studentIds
      : (Array.isArray(cycle?.studentIds) && cycle.studentIds.length > 0
        ? cycle.studentIds
        : (summary?.notYetStudentIds || []));
    try {
      const cycleRecord = await ensureCycle({
        standard,
        summary,
        decision: cycle?.decision || 'support',
        studentIds: ids
      });
      setPackTarget({
        cycleId: cycleRecord.id,
        standardCode: standard.code,
        standardName: standard.name,
        initialStudentIds: ids.map(String)
      });
    } catch {
      toast.error(t('reteach.createFailed'));
    }
  };

  const openSupportPrompt = async (standard, summary, cycle) => {
    const ids = Array.isArray(cycle?.studentIds) && cycle.studentIds.length > 0
      ? cycle.studentIds
      : (summary?.notYetStudentIds || []);
    try {
      const cycleRecord = await ensureCycle({
        standard,
        summary,
        decision: cycle?.decision || 'support',
        studentIds: ids
      });
      setPromptTarget({
        cycleId: cycleRecord.id,
        standardCode: standard.code,
        standardName: standard.name
      });
    } catch {
      toast.error(t('reteach.createFailed'));
    }
  };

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

  // A sent pack remembers its shape for the next one; the preference save is
  // secondary to the pack itself and never blocks the success message.
  const rememberPackChoice = (choice) => {
    dispatch(updateProfile({ uiPreferences: { academicExcellenceSupportPack: choice } }));
  };

  const openExplain = (standard) => {
    setExplainTarget({
      standardId: standard.id,
      standardCode: standard.code,
      standardName: standard.name,
      classId,
      subjectId,
      academicYear: effectiveYear,
      unitKey: resolvedUnitKey
    });
  };

  const openLiveGroup = (standard, summary) => {
    const studentIds = (summary?.notYetStudentIds || []).map(String);
    if (!resolvedUnitKey || studentIds.length === 0) return;
    setLiveGroupTarget({
      standardId: standard.id,
      standardCode: standard.code,
      standardName: standard.name,
      classId,
      subjectId,
      academicYear: effectiveYear,
      unitKey: resolvedUnitKey,
      studentIds
    });
  };

  const reteachActionsFor = (standard, summary, cycle) => {
    const studentIds = Array.isArray(cycle?.studentIds) && cycle.studentIds.length > 0
      ? cycle.studentIds
      : (summary?.notYetStudentIds || []);
    return {
      busy: creatingStandardId === String(standard.id),
      onBuildPack: () => openSupportPack(standard, summary, cycle, studentIds),
      onCopyPrompt: () => openSupportPrompt(standard, summary, cycle),
      onPlanLesson: () => openCycleThen(standard, summary, cycle, (cycleId) => {
        const query = buildReteachLessonQuery({
          cycleId,
          classId,
          subjectId,
          standardId: standard.id,
          unitKey: resolvedUnitKey,
          title: t('reteach.lessonTitle', { code: standard.code || standard.name })
        });
        return `/portal/lessons?${new URLSearchParams(query).toString()}`;
      }),
      onAssignPractice: () => openCycleThen(standard, summary, cycle, (cycleId) => {
        const query = buildReteachAssignQuery({
          cycleId,
          actionType: 'practice',
          classId,
          subjectId,
          standardId: standard.id,
          studentIds,
          mode: 'practice'
        });
        return `/portal/standards/assign?${new URLSearchParams(query).toString()}`;
      }),
      onScheduleRecheck: () => openCycleThen(standard, summary, cycle, (cycleId) => {
        const query = buildReteachAssignQuery({
          cycleId,
          actionType: 'recheck',
          classId,
          subjectId,
          standardId: standard.id,
          studentIds,
          mode: 'assessment'
        });
        return `/portal/standards/assign?${new URLSearchParams(query).toString()}`;
      })
    };
  };

  // One-tap respond (teaching status, new scoring only).
  const teachingStatus = results?.teachingStatus || null;
  const subjectName = (Array.isArray(subjectOptions) ? subjectOptions : [])
    .find((option) => String(option.id) === String(subjectId))?.name || '';
  const packChoice = user?.uiPreferences?.academicExcellenceSupportPack || {};

  const openDraftReview = (standard, cycleId) => {
    setDraftTarget({
      cycleId,
      standard,
      standardCode: standard.code,
      standardName: standard.name
    });
  };

  const buildSupportLesson = (standard) => {
    navigate(supportLessonPath({
      standard,
      subjectName,
      language: i18n.language,
      title: t('oneTap.lessonTitle', { code: standard.code || standard.name })
    }));
  };

  const startOneTap = async (standard) => {
    if (oneTapBusyStandardId || allStandards || !resolvedUnitKey) return;
    setOneTapBusyStandardId(String(standard.id));
    try {
      const result = await curriculumLoopService.respondToStandard({
        classId,
        subjectId,
        academicYear: effectiveYear,
        payload: {
          unitKey: resolvedUnitKey,
          standardId: standard.id,
          ...(packChoice.practiceCount ? { practiceCount: packChoice.practiceCount } : {}),
          ...(packChoice.recheckCount ? { recheckCount: packChoice.recheckCount } : {}),
          ...(packChoice.sessionType ? { sessionType: packChoice.sessionType } : {})
        }
      });
      refreshCycles();
      if (result?.draft && result?.cycle?.id) {
        openDraftReview(standard, result.cycle.id);
      } else {
        toast.error(t(supportDraftErrorKey(result?.draftError?.code)));
      }
    } catch (error) {
      toast.error(t(supportDraftErrorKey(error?.response?.data?.code)));
    } finally {
      setOneTapBusyStandardId('');
    }
  };

  const redraftOneTap = async (standard, cycle) => {
    if (oneTapBusyStandardId || !cycle?.id) return;
    setOneTapBusyStandardId(String(standard.id));
    try {
      await curriculumLoopService.draftSupportPack({
        cycleId: cycle.id,
        payload: {
          ...(packChoice.practiceCount ? { practiceCount: packChoice.practiceCount } : {}),
          ...(packChoice.recheckCount ? { recheckCount: packChoice.recheckCount } : {}),
          ...(packChoice.sessionType ? { sessionType: packChoice.sessionType } : {})
        }
      });
      refreshCycles();
      openDraftReview(standard, cycle.id);
    } catch (error) {
      toast.error(t(supportDraftErrorKey(error?.response?.data?.code)));
    } finally {
      setOneTapBusyStandardId('');
    }
  };

  const addToRound = async (standard, cycle, studentIds) => {
    if (oneTapBusyStandardId || !cycle?.id) return false;
    setOneTapBusyStandardId(String(standard.id));
    try {
      await curriculumLoopService.addCycleStudents({ cycleId: cycle.id, studentIds });
      toast.success(t('oneTap.added', { count: studentIds.length }));
      refreshCycles();
      return true;
    } catch (error) {
      toast.error(error?.response?.data?.message || t('oneTap.addFailed'));
      return false;
    } finally {
      setOneTapBusyStandardId('');
    }
  };

  const oneTapFor = (standard, summary, cycle) => {
    const state = oneTapStateFor({ teachingStatus, summary, cycle, readOnly: allStandards });
    if (state === 'off') return null;
    return {
      state,
      busy: oneTapBusyStandardId === String(standard.id),
      addable: addableStudentIds({ summary, cycle }).map((id) => ({
        id,
        name: studentById.get(id)?.name || id
      })),
      onStart: () => startOneTap(standard),
      onReview: () => cycle?.id && openDraftReview(standard, cycle.id),
      onRedraft: () => redraftOneTap(standard, cycle),
      onBuildLesson: () => buildSupportLesson(standard),
      onAddStudents: (studentIds) => addToRound(standard, cycle, studentIds)
    };
  };

  const recordDecision = async (standard, summary, choice, studentIds, note = '', followUpDate = '') => {
    if (allStandards) return false;
    const ids = Array.isArray(studentIds) ? studentIds : [];
    const decision = choiceToDecision(choice, ids.length);
    if (!decision) return false;
    setRecordingStandardId(String(standard.id));
    try {
      await ensureCycle({ standard, summary, decision, studentIds: ids, note, followUpDate });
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
    if (!cycle?.id || allStandards) return;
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
    if (allStandards || acceptAnswerBusy) return;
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
    if (allStandards || questionFlagBusyKey) return;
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
    if (allStandards || questionFlagBusyKey || !item?.flagId) return;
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

  const linkSource = async (source, role) => {
    const key = sourceKey(source);
    if (allStandards || !resolvedUnitKey || sourceLinkBusyKey) return;
    const payload = sourceLinkPayload(source, role);
    if (!payload) return;
    setSourceLinkBusyKey(key);
    try {
      await curriculumLoopService.linkUnitAssessment({
        classId,
        subjectId,
        academicYear: effectiveYear,
        unitKey: resolvedUnitKey,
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

  const handleUnitChange = (nextKey) => {
    setCellTarget(null);
    if (nextKey === ALL_STANDARDS_KEY) {
      setSelection({ scopeKey, unitKey: '', allStandards: true });
      return;
    }
    setSelection({ scopeKey, unitKey: nextKey, allStandards: false });
  };

  const markCurrentUnit = async () => {
    if (!mapId || !resolvedUnitKey || markingCurrent) return;
    setMarkingCurrent(true);
    try {
      await curriculumLoopService.setCurrentUnit({ mapId, unitKey: resolvedUnitKey });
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
      insufficient: t('unitResults.levels.insufficient'),
      no_evidence: t('unitResults.levels.noEvidence')
    };
    const csv = buildCsv({ standards: gridModel.visibleStandards, rows: gridModel.rows, levelLabels });
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const scope = allStandards ? 'all-standards' : (resolvedUnitKey || 'unit');
    link.href = url;
    link.download = `academic-excellence-${scope}-${effectiveYear || ''}.csv`.replace(/[^\w.-]+/g, '-');
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const showGrid = Boolean(results) && !unitsError && !resultsError;
  const showSkeleton = !unitsError && !resultsError
    && (unitsLoading || (resultsLoading && !results) || (hasUnits && !resolvedUnitKey && !allStandards));
  const showStartHere = showGrid && hasEvidence && standards.length > 0 && students.length > 0;

  const renderContent = () => {
    if (unitsError) return <ErrorState message={unitsError} onRetry={refresh} t={t} />;
    if (resultsError) return <ErrorState message={resultsError} onRetry={refresh} t={t} />;
    if (showSkeleton) return <GridSkeleton t={t} />;
    if (!results) return null;

    if (standards.length === 0) {
      return noUnits
        ? <EmptyState title={t('unitResults.all.empty')} hint={t('unitResults.all.noMapHint')} />
        : <EmptyState title={t('unitResults.standardsEmpty')} hint={t('unitResults.standardsEmptyHint')} />;
    }
    if (students.length === 0) {
      return <EmptyState title={t('unitResults.studentsEmpty')} hint={t('unitResults.studentsEmptyHint')} />;
    }
    if (!hasAnyEvidence(cells)) {
      return (
        <>
          <EmptyState
            title={allStandards ? t('unitResults.all.empty') : t('unitResults.noEvidence')}
            hint={allStandards ? t('unitResults.all.emptyHint') : t('unitResults.noEvidenceHint')}
          />
          {sources.length > 0 && (
            <div className="ae-state-sources">
              <UnitSourcesList
                sources={sources}
                standards={standards}
                language={i18n.language}
                canLink={!allStandards && Boolean(resolvedUnitKey)}
                busyKey={sourceLinkBusyKey}
                onLinkSource={linkSource}
                t={t}
              />
            </div>
          )}
        </>
      );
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

    return narrow ? (
      <MasteryCardList
        rows={gridModel.rows}
        standards={gridModel.visibleStandards}
        mode={levelMode}
        levelCount={levelCount}
        developingPercent={levelBands(results?.policy).developing}
        teachingStatus={results?.teachingStatus || null}
        t={t}
        onOpenCell={openCell}
      />
    ) : (
      <MasteryGrid
        visibleStrands={gridModel.visibleStrands}
        visibleStandards={gridModel.visibleStandards}
        rows={gridModel.rows}
        standardsWithStats={gridModel.standardsWithStats}
        mode={levelMode}
        levelCount={levelCount}
        developingPercent={levelBands(results?.policy).developing}
        teachingStatus={results?.teachingStatus || null}
        t={t}
        onOpenCell={openCell}
        onToggleStrand={toggleStrand}
        onOpenStandard={openStartHere}
      />
    );
  };

  return (
    <div className="ae-page">
      <ResultsToolbar
        t={t}
        title={allStandards ? t('unitResults.all.title') : t('unitResults.title')}
        subtitle={allStandards ? t('unitResults.all.subtitle') : t('unitResults.subtitle')}
        classOptions={classOptions}
        subjectOptions={subjectOptions}
        selectedClassId={classId}
        selectedSubjectId={subjectId}
        onSelectClass={onSelectClass}
        onSelectSubject={onSelectSubject}
        units={units}
        unitKey={allStandards ? ALL_STANDARDS_KEY : resolvedUnitKey}
        currentUnitKey={currentUnitKey}
        onUnitChange={handleUnitChange}
        loadingUnits={unitsLoading}
        markingCurrent={markingCurrent}
        onMarkCurrent={allStandards ? undefined : markCurrentUnit}
      >
        <GridTools
          t={t}
          mode={levelMode}
          onModeChange={setLevelMode}
          showMode={Boolean(results)}
          startHere={showStartHere ? {
            items: startHereItems,
            onOpen: openStartHere,
            hint: allStandards
              ? ''
              : t(narrow ? 'unitResults.decisions.hintNarrow' : 'unitResults.decisions.hintLine')
          } : null}
          onResponses={openResponses}
          responsesDisabled={!showGrid || gridModel.rows.length === 0}
          onSummaryList={allStandards ? undefined : () => setNarrativeOpen(true)}
          summariesDisabled={!resolvedUnitKey || resultsLoading}
          onRefresh={refresh}
          refreshing={unitsLoading || resultsLoading}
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

      <section className="ae-surface">
        <div className="ae-grid-region">
          {renderContent()}
        </div>
      </section>

      <CellDrawer
        target={drawerTarget}
        mode={levelMode}
        levelCount={levelCount}
        policy={results?.policy}
        t={t}
        canDecide={!allStandards}
        canOverride
        busy={drawerBusy}
        savedChoice={drawerSaved}
        history={historyEntries}
        historyLoading={historyLoading}
        historyError={historyError}
        canManageEvidence
        evidenceBusyId={evidenceBusyId}
        onSetAside={setAsideEntry}
        onUndoSetAside={undoSetAside}
        onTeacherCheck={saveTeacherCheck}
        teacherCheckBusy={teacherCheckBusy}
        onRecord={recordFromDrawer}
        onSupportPack={!allStandards && drawerTarget
          ? (studentId) => {
            if (drawerBusy) return;
            setCellTarget(null);
            openSupportPack(drawerTarget.standard, drawerTarget.summary, cycleByStandard.get(String(drawerTarget.standard.id)) || null, [studentId]);
          }
          : undefined}
        onCopyPrompt={!allStandards && drawerTarget
          ? () => {
            if (drawerBusy) return;
            setCellTarget(null);
            openSupportPrompt(drawerTarget.standard, drawerTarget.summary, cycleByStandard.get(String(drawerTarget.standard.id)) || null);
          }
          : undefined}
        onOverride={levelMode === 'reported' ? openOverride : undefined}
        onClose={() => { if (!drawerBusy) setCellTarget(null); }}
      />

      {responsesOpen && (
        <ResponsesWorkspace
          open
          narrow={narrow}
          cards={queueCards}
          students={students}
          units={units}
          unitKey={allStandards ? '' : resolvedUnitKey}
          unitsLoading={unitsLoading}
          onSelectUnit={handleUnitChange}
          loading={resultsLoading && !results}
          error={resultsError || ''}
          onRetry={refresh}
          cyclesError={Boolean(cyclesError)}
          activeStandardId={responsesStandardId}
          preferDetail={responsesPreferDetail}
          onSelectStandard={setResponsesStandardId}
          onClose={() => setResponsesOpen(false)}
          readOnly={allStandards}
          hasUnits={hasUnits}
          busyStandardId={recordingStandardId || creatingStandardId}
          closingStandardId={closingStandardId}
          onDecide={recordDecision}
          onUndo={undoDecision}
          onCloseCycle={closeCycleRound}
          onExplain={aiExplainOn && !allStandards ? openExplain : undefined}
          onMakeGroup={!allStandards ? openLiveGroup : undefined}
          onAssignPractice={!allStandards
            ? (standard, summary, cycle) => reteachActionsFor(standard, summary, cycle).onAssignPractice()
            : undefined}
          onAcceptAnswer={!allStandards ? acceptAnswer : undefined}
          onOpenStudent={!allStandards ? openCell : undefined}
          onFlagQuestion={!allStandards ? flagQuestion : undefined}
          onUnflagQuestion={!allStandards ? unflagQuestion : undefined}
          questionFlagBusyKey={questionFlagBusyKey}
          reteachFor={(standard, summary, cycle) => (
            cycle?.status === 'open' ? reteachActionsFor(standard, summary, cycle) : null
          )}
          oneTapFor={oneTapFor}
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

      {liveGroupTarget && (
        <LiveGroupModal
          key={`${liveGroupTarget.standardId}:${liveGroupTarget.unitKey}`}
          target={liveGroupTarget}
          t={t}
          onClose={() => setLiveGroupTarget(null)}
        />
      )}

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

      {packTarget && (
        <SupportPackModal
          target={packTarget}
          t={t}
          initialChoice={user?.uiPreferences?.academicExcellenceSupportPack}
          onRemember={rememberPackChoice}
          onClose={() => setPackTarget(null)}
          onSent={() => refreshCycles()}
          onCopyPrompt={() => {
            setPromptTarget({
              cycleId: packTarget.cycleId,
              standardCode: packTarget.standardCode,
              standardName: packTarget.standardName
            });
            setPackTarget(null);
          }}
        />
      )}

      {draftTarget && (
        <SupportDraftReviewModal
          key={draftTarget.cycleId}
          target={draftTarget}
          students={students}
          t={t}
          onClose={() => setDraftTarget(null)}
          onSent={() => refreshCycles()}
          onBuildLesson={() => buildSupportLesson(draftTarget.standard)}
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

      <UnitNarrativePanel
        open={narrativeOpen}
        t={t}
        lang={narrativeLang}
        classId={classId}
        subjectId={subjectId}
        academicYear={effectiveYear}
        unitKey={allStandards ? '' : resolvedUnitKey}
        polishOn={narrativePolishOn}
        onTogglePolish={(value) => dispatch(updateProfile({
          uiPreferences: { academicExcellenceNarrativePolish: value }
        }))}
        onClose={() => setNarrativeOpen(false)}
      />

      <CurriculumLoopGuideModal open={guideOpen} onClose={() => setGuideOpen(false)} />
    </div>
  );
};

export default UnitResultsTab;
