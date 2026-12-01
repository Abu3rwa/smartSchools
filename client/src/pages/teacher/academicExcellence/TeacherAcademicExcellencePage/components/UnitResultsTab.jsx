import { useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { selectCurrentAcademicYear } from '../../../../../store/slices/uiSlice';
import useUnitResults from '../hooks/useUnitResults';
import useReteachCycles from '../hooks/useReteachCycles';
import UnitResultsFilters from './UnitResultsFilters';
import StandardMasteryGrid from './StandardMasteryGrid';
import StandardDecisionCard from './StandardDecisionCard';
import LevelOverrideModal from './LevelOverrideModal';
import CurriculumLoopGuideModal from '../../../../../components/curriculumLoop/CurriculumLoopGuideModal';
import { hasAnyEvidence, indexSummaries } from '../utils/unitResultsPresentation';
import { buildReteachAssignQuery, buildReteachLessonQuery } from '../../../../../utils/reteachPrefill';
import curriculumLoopService from '../../../../../services/curriculumLoopService';

const sourceTypeLabelKey = (sourceType) => {
  if (sourceType === 'standards_test') return 'hub.assessments.sourceTypes.standard_assignment';
  if (sourceType === 'google_form') return 'hub.assessments.sourceTypes.google_form';
  return 'hub.assessments.sourceTypes.gradebook_assessment';
};

const ErrorState = ({ message, onRetry, t }) => (
  <div className="teacher-ae-error unit-results-error">
    <p>{message || t('unitResults.loadFailed')}</p>
    <button type="button" className="teacher-ae-btn" onClick={onRetry}>{t('unitResults.retry')}</button>
  </div>
);

const EmptyState = ({ title, hint }) => (
  <div className="teacher-ae-empty unit-results-empty">
    <p className="unit-results-empty-title">{title}</p>
    {hint && <p className="unit-results-empty-hint">{hint}</p>}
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

const ResultsContent = ({ results, summaryMap, t, reteachActionsFor, reteachHistoryError, mode, levelCount, onOverride }) => {
  const standards = Array.isArray(results.standards) ? results.standards : [];
  const students = Array.isArray(results.students) ? results.students : [];
  const cells = Array.isArray(results.cells) ? results.cells : [];
  const sources = Array.isArray(results.sources) ? results.sources : [];

  if (standards.length === 0) {
    return <EmptyState title={t('unitResults.standardsEmpty')} hint={t('unitResults.standardsEmptyHint')} />;
  }

  if (students.length === 0) {
    return <EmptyState title={t('unitResults.studentsEmpty')} hint={t('unitResults.studentsEmptyHint')} />;
  }

  if (!hasAnyEvidence(cells)) {
    return (
      <>
        <EmptyState title={t('unitResults.noEvidence')} hint={t('unitResults.noEvidenceHint')} />
        {sources.length > 0 && <SourceList sources={sources} t={t} />}
      </>
    );
  }

  return (
    <>
      {mode === 'reported' && (
        <p className="unit-results-muted">{t('unitResults.reported.hint')}</p>
      )}
      <StandardMasteryGrid
        standards={standards}
        students={students}
        cells={cells}
        t={t}
        mode={mode}
        levelCount={levelCount}
        onOverride={mode === 'reported' ? onOverride : undefined}
      />

      <section className="teacher-ae-panel unit-results-decisions-panel">
        <h2>{t('unitResults.decisionPanel')}</h2>
        {reteachHistoryError && (
          <p className="unit-results-muted">{t('reteach.historyUnavailable')}</p>
        )}
        <div className="unit-results-decisions">
          {standards.map((standard) => {
            const summary = summaryMap.get(standard.id);
            return (
              <StandardDecisionCard
                key={standard.id}
                standard={standard}
                summary={summary}
                t={t}
                reteach={summary?.notYet > 0 ? reteachActionsFor(standard, summary) : null}
              />
            );
          })}
        </div>
      </section>

      {sources.length > 0 && (
        <section className="teacher-ae-panel unit-results-sources">
          <h2>{t('unitResults.sources.title')}</h2>
          <SourceList sources={sources} showRole t={t} />
        </section>
      )}
    </>
  );
};

const UnitResultsTab = ({ classId, subjectId, classLabel, subjectLabel, initialUnitKey = '', academicYear = '' }) => {
  const { t } = useTranslation('curriculumLoop');
  const navigate = useNavigate();
  const currentYear = useSelector(selectCurrentAcademicYear);
  const effectiveYear = academicYear || currentYear;
  const scopeKey = `${classId || ''}:${subjectId || ''}`;
  const [selection, setSelection] = useState({ scopeKey, unitKey: initialUnitKey || '' });

  // A pick only applies to the scope it was made in; a new class or subject
  // falls back to the incoming preference and then the first unit.
  const preferredUnitKey = selection.scopeKey === scopeKey
    ? selection.unitKey
    : (initialUnitKey || '');

  const {
    scopeReady,
    units,
    unitsLoading,
    unitsError,
    resolvedUnitKey,
    results,
    resultsLoading,
    resultsError,
    refresh
  } = useUnitResults({
    classId,
    subjectId,
    academicYear: effectiveYear,
    unitKey: preferredUnitKey,
    unitsFailedText: t('unitResults.unitsFailed'),
    loadFailedText: t('unitResults.loadFailed')
  });

  const { cyclesError, creatingStandardId, ensureCycle } = useReteachCycles({
    classId,
    subjectId,
    academicYear: effectiveYear,
    unitKey: resolvedUnitKey
  });

  const openCycleThen = async (standard, summary, buildPath) => {
    try {
      const cycle = await ensureCycle({ standard, summary });
      navigate(buildPath(cycle.id));
    } catch (error) {
      toast.error(error?.response?.data?.message || t('reteach.createFailed'));
    }
  };

  const reteachActionsFor = (standard, summary) => ({
    busy: creatingStandardId === String(standard.id),
    onPlanLesson: () => openCycleThen(standard, summary, (cycleId) => {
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
    onAssignPractice: () => openCycleThen(standard, summary, (cycleId) => {
      const query = buildReteachAssignQuery({
        cycleId,
        actionType: 'practice',
        classId,
        subjectId,
        standardId: standard.id,
        studentIds: summary?.notYetStudentIds || [],
        mode: 'practice'
      });
      return `/portal/standards/assign?${new URLSearchParams(query).toString()}`;
    }),
    onScheduleRecheck: () => openCycleThen(standard, summary, (cycleId) => {
      const query = buildReteachAssignQuery({
        cycleId,
        actionType: 'recheck',
        classId,
        subjectId,
        standardId: standard.id,
        studentIds: summary?.notYetStudentIds || [],
        mode: 'assessment'
      });
      return `/portal/standards/assign?${new URLSearchParams(query).toString()}`;
    })
  });

  const summaryMap = useMemo(
    () => indexSummaries(results?.standardSummaries),
    [results]
  );

  const levelCount = Number(results?.policy?.levelCount) || 4;
  const [levelMode, setLevelMode] = useState('current');
  const [overrideTarget, setOverrideTarget] = useState(null);
  const [overrideBusy, setOverrideBusy] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);

  const openOverride = (student, standard, cell) => {
    const reported = cell?.reported || null;
    setOverrideTarget({
      studentId: student.id,
      studentName: student.name || student.id,
      standardId: standard.id,
      standardCode: standard.code,
      standardName: standard.name,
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

  const handleUnitChange = (nextKey) => setSelection({ scopeKey, unitKey: nextKey });

  const modeToggle = results ? (
    <div className="unit-results-mode-toggle" role="group" aria-label={t('unitResults.mode.label')}>
      <button
        type="button"
        className={levelMode === 'current' ? 'active' : ''}
        aria-pressed={levelMode === 'current'}
        onClick={() => setLevelMode('current')}
      >
        {t('unitResults.mode.current')}
      </button>
      <button
        type="button"
        className={levelMode === 'reported' ? 'active' : ''}
        aria-pressed={levelMode === 'reported'}
        onClick={() => setLevelMode('reported')}
      >
        {t('unitResults.mode.reported')}
      </button>
    </div>
  ) : null;

  const header = (
    <div className="unit-results-header">
      <div>
        <h2 className="unit-results-title">{t('unitResults.title')}</h2>
        <p className="unit-results-subtitle">{t('unitResults.subtitle')}</p>
      </div>
      <div className="unit-results-header-actions">
        {modeToggle}
        <button
          type="button"
          className="teacher-ae-btn"
          onClick={refresh}
          disabled={!scopeReady || unitsLoading || resultsLoading}
        >
          {t('unitResults.refresh')}
        </button>
        <button
          type="button"
          className="teacher-ae-btn"
          onClick={() => setGuideOpen(true)}
        >
          {t('guide.open')}
        </button>
      </div>
    </div>
  );

  if (!scopeReady) {
    return (
      <section className="teacher-ae-panel">
        {header}
        <EmptyState title={t('unitResults.needScope')} />
        <CurriculumLoopGuideModal open={guideOpen} onClose={() => setGuideOpen(false)} />
      </section>
    );
  }

  const hasUnits = Boolean(units && units.length > 0);

  return (
    <section className="teacher-ae-panel unit-results-panel">
      {header}
      <UnitResultsFilters
        units={units}
        unitKey={resolvedUnitKey}
        onUnitChange={handleUnitChange}
        classLabel={classLabel}
        subjectLabel={subjectLabel}
        loading={unitsLoading}
        t={t}
      />

      {unitsLoading && <p className="teacher-ae-loading">{t('unitResults.unitsLoading')}</p>}

      {unitsError && <ErrorState message={unitsError} onRetry={refresh} t={t} />}

      {!unitsLoading && !unitsError && units && units.length === 0 && (
        <EmptyState title={t('unitResults.unitsEmpty')} hint={t('unitResults.unitsEmptyHint')} />
      )}

      {!unitsLoading && !unitsError && hasUnits && !resolvedUnitKey && (
        <p className="teacher-ae-loading">{t('unitResults.loading')}</p>
      )}

      {resolvedUnitKey && resultsLoading && <p className="teacher-ae-loading">{t('unitResults.loading')}</p>}

      {resolvedUnitKey && resultsError && <ErrorState message={resultsError} onRetry={refresh} t={t} />}

      {resolvedUnitKey && results && !resultsLoading && !resultsError && (
        <ResultsContent
          results={results}
          summaryMap={summaryMap}
          t={t}
          reteachActionsFor={reteachActionsFor}
          reteachHistoryError={Boolean(cyclesError)}
          mode={levelMode}
          levelCount={levelCount}
          onOverride={openOverride}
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

      <CurriculumLoopGuideModal open={guideOpen} onClose={() => setGuideOpen(false)} />
    </section>
  );
};

export default UnitResultsTab;
