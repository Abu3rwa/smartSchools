import { useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import useFocusTrap from '../../../../../hooks/useFocusTrap';
import curriculumLoopService from '../../../../../services/curriculumLoopService';
import { printableErrorText } from '../../../../../utils/printDocument';
import { resolveUnitSelection } from '../utils/unitResultsPresentation';
import UnitSelect from './UnitSelect';
import './UnitNarrativePanel.css';

const errorCode = (error) => error?.response?.data?.code || '';

/**
 * D1/D2/D6/D3. Shows the unit's sentences exactly as the evidence engine
 * produced them, lets the teacher approve them, optionally ask for a
 * number-locked AI polish, edit each student's next step, and print a parent
 * meeting sheet. Engine levels are never editable here; only the next step is.
 */
const UnitNarrativePanel = ({
  open,
  t,
  lang = 'en',
  classId,
  subjectId,
  academicYear,
  units = [],
  currentUnitKey = '',
  polishOn = false,
  onTogglePolish,
  onClose
}) => {
  const [unitKey, setUnitKey] = useState(() => resolveUnitSelection({ currentUnitKey, units }));
  const [data, setData] = useState(null);
  const [reloadToken, setReloadToken] = useState(0);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [polishBusy, setPolishBusy] = useState(false);
  const [polishError, setPolishError] = useState('');
  const [polished, setPolished] = useState(null);
  const [acceptBusy, setAcceptBusy] = useState(false);
  const [acceptError, setAcceptError] = useState('');
  const [drafts, setDrafts] = useState({});
  const [savingId, setSavingId] = useState('');
  const [printingId, setPrintingId] = useState('');
  const dialogRef = useRef(null);

  useFocusTrap({ active: Boolean(open), containerRef: dialogRef, onEscape: onClose });

  useEffect(() => {
    if (!open || !unitKey) return undefined;
    let cancelled = false;
    setLoading(true);
    setLoadError('');
    setPolished(null);
    setPolishError('');
    setAcceptError('');
    setDrafts({});
    curriculumLoopService
      .getUnitNarrative({ classId, subjectId, academicYear, unitKey, lang })
      .then((payload) => {
        if (!cancelled) setData(payload);
      })
      .catch((error) => {
        if (!cancelled) setLoadError(error?.response?.data?.message || t('narrative.loadFailed'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, classId, subjectId, academicYear, unitKey, lang, t, reloadToken]);

  if (!open) return null;

  const scope = { classId, subjectId, academicYear, unitKey, lang };
  const classSummary = data?.classSummary || null;

  const applyApproved = (text) => {
    setData((previous) => (previous ? {
      ...previous,
      classSummary: {
        ...previous.classSummary,
        approved: { text, approvedAt: new Date().toISOString(), stale: false },
        staleApproved: false
      }
    } : previous));
    setPolished(null);
  };

  const handleAccept = async (template) => {
    if (!template || acceptBusy) return;
    setAcceptBusy(true);
    setAcceptError('');
    try {
      const result = await curriculumLoopService.acceptUnitNarrative({ ...scope, template });
      applyApproved(result.text);
      toast.success(t('narrative.accepted'));
    } catch (error) {
      setAcceptError(error?.response?.data?.message || t('narrative.acceptFailed'));
    } finally {
      setAcceptBusy(false);
    }
  };

  const handlePolish = async () => {
    if (!polishOn || polishBusy) return;
    setPolishBusy(true);
    setPolishError('');
    try {
      const result = await curriculumLoopService.polishUnitNarrative(scope);
      setPolished(result);
      if (!result?.polished) toast(t('narrative.polishEmpty'));
    } catch (error) {
      setPolished(null);
      setPolishError(errorCode(error) === 'NARRATIVE_AI_OFF'
        ? t('narrative.needsPreference')
        : t('narrative.polishFailed'));
    } finally {
      setPolishBusy(false);
    }
  };

  const handleSaveNextStep = async (student) => {
    if (savingId) return;
    const draft = drafts[student.studentId] !== undefined ? drafts[student.studentId] : student.nextStep.text;
    setSavingId(student.studentId);
    try {
      const saved = await curriculumLoopService.saveStudentNarrative({
        ...scope,
        studentId: student.studentId,
        nextStep: draft,
        phraseKey: student.nextStep.phraseKey
      });
      setData((previous) => (previous ? {
        ...previous,
        students: previous.students.map((entry) => (
          entry.studentId === student.studentId
            ? { ...entry, nextStep: { ...entry.nextStep, ...saved.nextStep } }
            : entry
        ))
      } : previous));
      setDrafts((previous) => {
        const next = { ...previous };
        delete next[student.studentId];
        return next;
      });
      toast.success(t('narrative.nextStepSaved'));
    } catch (error) {
      toast.error(error?.response?.data?.message || t('narrative.nextStepFailed'));
    } finally {
      setSavingId('');
    }
  };

  const handlePrint = async (student) => {
    if (printingId) return;
    setPrintingId(student.studentId);
    try {
      await curriculumLoopService.printStudentParentSheet({ ...scope, studentId: student.studentId });
    } catch (error) {
      toast.error(printableErrorText(error, t('narrative.printFailed')));
    } finally {
      setPrintingId('');
    }
  };

  return (
    <div className="unit-results-modal-backdrop" role="presentation" onClick={onClose}>
      <div
        ref={dialogRef}
        className="unit-results-modal narrative-panel"
        role="dialog"
        aria-modal="true"
        aria-label={t('narrative.title')}
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
      >
        <header className="unit-results-modal-header">
          <h3>{t('narrative.title')}</h3>
          <button type="button" className="unit-results-modal-close" onClick={onClose} aria-label={t('narrative.close')}>
            ×
          </button>
        </header>
        <p className="unit-results-modal-subtitle">{t('narrative.subtitle')}</p>
        <label className="unit-results-field">
          <span>{t('unitResults.filters.unitLabel')}</span>
          <UnitSelect
            t={t}
            units={units}
            value={unitKey}
            currentUnitKey={currentUnitKey}
            onChange={setUnitKey}
            label={t('unitResults.filters.unitLabel')}
            className="ae-compact-select"
            disabled={Boolean(acceptBusy || polishBusy || savingId || printingId)}
          />
        </label>

        {loading && <p className="unit-results-muted">{t('unitResults.loading')}</p>}
        {loadError && (
          <div className="unit-results-field-error" role="alert">
            <p>{loadError}</p>
            <button type="button" className="teacher-ae-btn" onClick={() => setReloadToken((value) => value + 1)}>
              {t('unitResults.retry')}
            </button>
          </div>
        )}

        {!loading && !loadError && classSummary && (
          <>
            <section className="ae-drawer-section narrative-class">
              <h3>{t('narrative.classTitle')}</h3>
              <p className="narrative-text">{classSummary.text}</p>

              {classSummary.approved && (
                <div className="narrative-approved">
                  <span className="narrative-badge">{t('narrative.approvedBadge')}</span>
                  <p className="narrative-text">{classSummary.approved.text}</p>
                  {classSummary.staleApproved && (
                    <p className="narrative-warning" role="status">{t('narrative.stale')}</p>
                  )}
                </div>
              )}

              <div className="narrative-actions">
                <button
                  type="button"
                  className="teacher-ae-btn"
                  disabled={acceptBusy || !classSummary.template}
                  onClick={() => handleAccept(classSummary.template)}
                >
                  {acceptBusy ? t('narrative.saving') : t('narrative.accept')}
                </button>

                <label className="narrative-toggle">
                  <input
                    type="checkbox"
                    checked={polishOn}
                    onChange={(event) => onTogglePolish?.(event.target.checked)}
                  />
                  <span>{t('narrative.preferenceLabel')}</span>
                </label>

                <button
                  type="button"
                  className="teacher-ae-btn"
                  disabled={!polishOn || polishBusy}
                  title={polishOn ? undefined : t('narrative.needsPreference')}
                  onClick={handlePolish}
                >
                  {polishBusy ? t('narrative.polishing') : t('narrative.polish')}
                </button>
              </div>
              <p className="unit-results-muted">{t('narrative.preferenceHint')}</p>
              {acceptError && <p className="unit-results-field-error" role="alert">{acceptError}</p>}
              {polishError && <p className="unit-results-field-error" role="alert">{polishError}</p>}

              {polished && (
                <div className="narrative-polished">
                  <h4>{t('narrative.aiWording')}</h4>
                  <p className="narrative-text">{polished.text}</p>
                  <div className="narrative-actions">
                    <button
                      type="button"
                      className="teacher-ae-btn primary"
                      disabled={acceptBusy || !polished.template}
                      onClick={() => handleAccept(polished.template)}
                    >
                      {t('narrative.usePolished')}
                    </button>
                  </div>
                </div>
              )}
            </section>

            <section className="ae-drawer-section">
              <h3>{t('narrative.studentsTitle')}</h3>
              <p className="unit-results-muted">{t('narrative.engineNote')}</p>

              {data.students.length === 0 && <p className="unit-results-muted">{t('narrative.studentsEmpty')}</p>}

              <ul className="narrative-students">
                {data.students.map((student) => {
                  const draft = drafts[student.studentId] !== undefined
                    ? drafts[student.studentId]
                    : student.nextStep.text;
                  return (
                    <li key={student.studentId} className="narrative-student">
                      <div className="narrative-student-head">
                        <strong>{student.name}</strong>
                        <button
                          type="button"
                          className="teacher-ae-btn"
                          disabled={printingId === student.studentId}
                          onClick={() => handlePrint(student)}
                        >
                          {printingId === student.studentId ? t('narrative.printing') : t('narrative.printSheet')}
                        </button>
                      </div>

                      <p className="narrative-line">
                        <span className="narrative-label">{t('narrative.strong')}</span>
                        {student.strongIn.text}
                      </p>
                      <p className="narrative-line">
                        <span className="narrative-label">{t('narrative.working')}</span>
                        {student.workingOn.text}
                      </p>
                      {student.workingOn.waitingText && (
                        <p className="narrative-line">{student.workingOn.waitingText}</p>
                      )}
                      {student.workingOn.help.length > 0 && (
                        <div className="narrative-help">
                          <span className="narrative-label">{t('narrative.help')}</span>
                          <ul>
                            {student.workingOn.help.map((line, index) => (
                              <li key={`${student.studentId}_help_${index}`}>{line.text}</li>
                            ))}
                          </ul>
                        </div>
                      )}

                      <label className="unit-results-field narrative-next-step">
                        <span>{t('narrative.nextStep')}</span>
                        <textarea
                          rows={2}
                          value={draft}
                          placeholder={student.nextStepOptions[0]?.text || ''}
                          onChange={(event) => setDrafts((previous) => ({
                            ...previous,
                            [student.studentId]: event.target.value
                          }))}
                        />
                      </label>
                      <div className="narrative-actions">
                        {student.nextStepOptions[0]?.text
                          && student.nextStepOptions[0].text !== draft && (
                            <button
                              type="button"
                              className="teacher-ae-btn"
                              onClick={() => setDrafts((previous) => ({
                                ...previous,
                                [student.studentId]: student.nextStepOptions[0].text
                              }))}
                            >
                              {t('narrative.useSuggestion')}
                            </button>
                        )}
                        <button
                          type="button"
                          className="teacher-ae-btn primary"
                          disabled={savingId === student.studentId}
                          onClick={() => handleSaveNextStep(student)}
                        >
                          {savingId === student.studentId ? t('narrative.saving') : t('narrative.nextStepSave')}
                        </button>
                      </div>
                      <p className="unit-results-muted">{t('narrative.nextStepHint')}</p>
                    </li>
                  );
                })}
              </ul>
            </section>
          </>
        )}

        <div className="unit-results-modal-actions">
          <span className="unit-results-modal-spacer" />
          <button type="button" className="teacher-ae-btn" onClick={onClose}>
            {t('narrative.close')}
          </button>
        </div>
      </div>
    </div>
  );
};

export default UnitNarrativePanel;
