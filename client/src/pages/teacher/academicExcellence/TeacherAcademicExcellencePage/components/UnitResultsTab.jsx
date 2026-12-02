import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { selectCurrentAcademicYear } from '../../../../../store/slices/uiSlice';
import { selectUser } from '../../../../../store/slices/authSlice';
import useDebouncedValue from '../../../../../hooks/useDebouncedValue';
import useUnitResults from '../hooks/useUnitResults';
import useReteachCycles from '../hooks/useReteachCycles';
import useGridPreferences from '../hooks/useGridPreferences';
import ResultsToolbar from './ResultsToolbar';
import GridTools from './GridTools';
import MasteryGrid from './MasteryGrid';
import MasteryCardList from './MasteryCardList';
import CellDrawer from './CellDrawer';
import SideDrawer from './SideDrawer';
import GridSkeleton from './GridSkeleton';
import StandardDecisionCard from './StandardDecisionCard';
import LevelOverrideModal from './LevelOverrideModal';
import CurriculumLoopGuideModal from '../../../../../components/curriculumLoop/CurriculumLoopGuideModal';
import {
  ALL_STANDARDS_KEY,
  choiceToDecision,
  hasAnyEvidence,
  indexSummaries,
  isAllStandards
} from '../utils/unitResultsPresentation';
import { buildCsv, buildGridRows } from '../utils/gridView';
import { buildReteachAssignQuery, buildReteachLessonQuery } from '../../../../../utils/reteachPrefill';
import curriculumLoopService from '../../../../../services/curriculumLoopService';

const sourceTypeLabelKey = (sourceType) => {
  if (sourceType === 'standards_test') return 'hub.assessments.sourceTypes.standard_assignment';
  if (sourceType === 'google_form') return 'hub.assessments.sourceTypes.google_form';
  if (sourceType === 'in_app_quiz') return 'hub.assessments.sourceTypes.in_app_quiz';
  if (sourceType === 'live_lesson') return 'hub.assessments.sourceTypes.live_lesson';
  return 'hub.assessments.sourceTypes.gradebook_assessment';
};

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

const SourceList = ({ sources, showRole, t }) => (
  <ul className="unit-results-source-list">
    {sources.map((source) => (
      <li key={`${source.sourceType}_${source.sourceId}`} className="unit-results-source">
        <span className="unit-results-source-type">{t(sourceTypeLabelKey(source.sourceType))}</span>
        <span className="unit-results-source-title">{source.title || '—'}</span>
        {showRole && (
          <span className="unit-results-source-role">
            {source.role ? t(`hub.roles.${source.role}`) : t('unitResults.sources.unlinked')}
          </span>
        )}
      </li>
    ))}
  </ul>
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
  const { t } = useTranslation('curriculumLoop');
  const navigate = useNavigate();
  const [, setSearchParams] = useSearchParams();
  const currentYear = useSelector(selectCurrentAcademicYear);
  const user = useSelector(selectUser);
  const effectiveYear = academicYear || currentYear;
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
  const [statusFilter, setStatusFilter] = useState('all');
  const [sortKey, setSortKey] = useState('name');
  const { hiddenStrands, toggleStrand, showAllStrands } = useGridPreferences(user?.id || user?._id || '');
  const [responsesOpen, setResponsesOpen] = useState(false);
  const [cellTarget, setCellTarget] = useState(null);
  const [drawerBusy, setDrawerBusy] = useState(false);
  const [drawerSaved, setDrawerSaved] = useState(false);
  const [overrideTarget, setOverrideTarget] = useState(null);
  const [overrideBusy, setOverrideBusy] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);

  const { cycles, cyclesError, creatingStandardId, ensureCycle } = useReteachCycles({
    classId,
    subjectId,
    academicYear: effectiveYear,
    unitKey: allStandards ? '' : resolvedUnitKey
  });

  useEffect(() => {
    setCellTarget(null);
    setResponsesOpen(false);
  }, [scopeKey]);

  useEffect(() => {
    setDrawerBusy(false);
    setDrawerSaved(false);
  }, [cellTarget]);

  // Current-status filters and sorts have no meaning in reported mode, so they
  // are reset rather than silently narrowing a grid whose controls are hidden.
  useEffect(() => {
    if (levelMode !== 'reported') return;
    setNeedsSupportOnly(false);
    setStatusFilter('all');
    setSortKey((current) => (current === 'mastered' || current === 'support' ? 'name' : current));
  }, [levelMode]);

  const cycleByStandard = useMemo(() => {
    const map = new Map();
    for (const cycle of Array.isArray(cycles) ? cycles : []) {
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

  const standards = useMemo(() => (Array.isArray(results?.standards) ? results.standards : []), [results]);
  const students = useMemo(() => (Array.isArray(results?.students) ? results.students : []), [results]);
  const cells = useMemo(() => (Array.isArray(results?.cells) ? results.cells : []), [results]);
  const sources = useMemo(() => (Array.isArray(results?.sources) ? results.sources : []), [results]);
  const summaryMap = useMemo(() => indexSummaries(results?.standardSummaries), [results]);
  const levelCount = Number(results?.policy?.levelCount) || 4;

  const hiddenSet = useMemo(() => new Set(hiddenStrands), [hiddenStrands]);
  const gridModel = useMemo(() => buildGridRows({
    students,
    standards,
    cells,
    summaryMap,
    hiddenStrands: hiddenSet,
    statusFilter,
    needsSupportOnly,
    query: debouncedQuery,
    sortKey
  }), [students, standards, cells, summaryMap, hiddenSet, statusFilter, needsSupportOnly, debouncedQuery, sortKey]);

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

  const openCell = useCallback((studentId, standardId) => {
    setResponsesOpen(false);
    setCellTarget({ studentId: String(studentId), standardId: String(standardId) });
  }, []);

  const openResponses = () => {
    setCellTarget(null);
    setResponsesOpen(true);
  };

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

  const reteachActionsFor = (standard, summary, cycle) => {
    const studentIds = Array.isArray(cycle?.studentIds) && cycle.studentIds.length > 0
      ? cycle.studentIds
      : (summary?.notYetStudentIds || []);
    return {
      busy: creatingStandardId === String(standard.id),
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

  const recordDecision = async (standard, summary, choice, studentIds) => {
    if (allStandards) return false;
    const ids = Array.isArray(studentIds) ? studentIds : [];
    const decision = choiceToDecision(choice, ids.length);
    if (!decision) return false;
    try {
      await ensureCycle({ standard, summary, decision, studentIds: ids });
      toast.success(t('unitResults.decisions.recorded'));
      return true;
    } catch {
      toast.error(t('unitResults.decisions.recordFailed'));
      return false;
    }
  };

  const recordFromDrawer = async (choice) => {
    if (!drawerTarget || drawerBusy) return;
    setDrawerBusy(true);
    const ids = choice === 'support' ? [drawerTarget.student.id] : [];
    const saved = await recordDecision(drawerTarget.standard, drawerTarget.summary, choice, ids);
    setDrawerBusy(false);
    if (saved) setDrawerSaved(true);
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
              <SourceList sources={sources} t={t} />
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
        t={t}
        onOpenCell={openCell}
        onToggleStrand={toggleStrand}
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
        mode={levelMode}
        onModeChange={setLevelMode}
        showMode={Boolean(results)}
        onResponses={openResponses}
        responsesDisabled={!showGrid || gridModel.rows.length === 0}
        onRefresh={refresh}
        refreshing={unitsLoading || resultsLoading}
        onGuide={() => setGuideOpen(true)}
      />

      <section className="ae-surface">
        <GridTools
          t={t}
          mode={levelMode}
          query={query}
          onQueryChange={setQuery}
          needsSupportOnly={needsSupportOnly}
          onToggleNeedsSupport={() => setNeedsSupportOnly((value) => !value)}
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
        />

        <div className="ae-grid-region">
          {renderContent()}
        </div>
      </section>

      <CellDrawer
        target={drawerTarget}
        mode={levelMode}
        levelCount={levelCount}
        t={t}
        canDecide={!allStandards}
        canOverride
        busy={drawerBusy}
        savedChoice={drawerSaved}
        onRecord={recordFromDrawer}
        onOverride={levelMode === 'reported' ? openOverride : undefined}
        onClose={() => { if (!drawerBusy) setCellTarget(null); }}
      />

      <SideDrawer
        open={responsesOpen}
        title={t('unitResults.responses.title')}
        closeLabel={t('unitResults.responses.close')}
        onClose={() => setResponsesOpen(false)}
        testId="ae-responses-drawer"
      >
        {cyclesError && <p className="unit-results-muted">{t('reteach.historyUnavailable')}</p>}
        <div className="unit-results-decisions">
          {standards.map((standard) => {
            const summary = summaryMap.get(standard.id);
            const cycle = cycleByStandard.get(String(standard.id)) || null;
            return (
              <StandardDecisionCard
                key={standard.id}
                standard={standard}
                summary={summary}
                students={students}
                t={t}
                cycle={cycle}
                readOnly={allStandards}
                busy={creatingStandardId === String(standard.id)}
                onDecide={(choice, studentIds) => recordDecision(standard, summary, choice, studentIds)}
                reteach={cycle ? reteachActionsFor(standard, summary, cycle) : null}
              />
            );
          })}
        </div>
        {sources.length > 0 && (
          <section className="ae-drawer-section">
            <h3>{t('unitResults.sources.title')}</h3>
            <SourceList sources={sources} showRole t={t} />
          </section>
        )}
      </SideDrawer>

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

      <CurriculumLoopGuideModal open={guideOpen} onClose={() => setGuideOpen(false)} />
    </div>
  );
};

export default UnitResultsTab;
