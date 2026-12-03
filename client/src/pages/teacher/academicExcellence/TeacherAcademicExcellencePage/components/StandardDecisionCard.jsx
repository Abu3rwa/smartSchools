import { useState } from 'react';
import { HiStar } from 'react-icons/hi';
import ItemAnalysisPanel from './ItemAnalysisPanel';
import ReteachActionMenu from './ReteachActionMenu';
import { decisionPresentation } from '../utils/unitResultsPresentation';

const StandardDecisionCard = ({
  standard,
  summary,
  students = [],
  t,
  cycle,
  readOnly = false,
  busy = false,
  onDecide,
  onCloseCycle,
  onExplain,
  onMakeGroup,
  reteach
}) => {
  const [supportOpen, setSupportOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);

  const met = summary?.met ?? 0;
  const notYet = summary?.notYet ?? 0;
  const insufficient = summary?.insufficient ?? 0;
  const noEvidence = summary?.noEvidence ?? 0;
  const assessed = met + notYet;
  const decision = decisionPresentation(summary?.decision);
  const code = standard.code || standard.name || '';

  const studentsById = new Map(
    (Array.isArray(students) ? students : []).map((student) => [String(student.id), student])
  );
  const notYetStudents = (summary?.notYetStudentIds || []).map((id) => ({
    id: String(id),
    name: studentsById.get(String(id))?.name || String(id)
  }));

  const openSupport = () => {
    setSelectedIds(notYetStudents.map((student) => student.id));
    setSupportOpen(true);
  };

  const toggleStudent = (studentId) => {
    setSelectedIds((previous) => (
      previous.includes(studentId)
        ? previous.filter((id) => id !== studentId)
        : [...previous, studentId]
    ));
  };

  const recordSupport = () => {
    if (selectedIds.length === 0) return;
    onDecide('support', selectedIds);
    setSupportOpen(false);
  };

  const canChoose = !readOnly && assessed > 0 && !busy;

  return (
    <article className="unit-results-decision-card" id={`ae-decision-${standard.id}`}>
      <header className="unit-results-decision-header">
        <div className="unit-results-decision-title">
          {standard.isPriority && (
            <HiStar className="unit-results-star" aria-label={t('unitResults.priority')} />
          )}
          <strong>{standard.code || standard.name}</strong>
          {standard.code && standard.name && (
            <span className="unit-results-decision-name">{standard.name}</span>
          )}
        </div>
        <div className="unit-results-counts">
          <span className="unit-results-count met">{t('unitResults.counts.met')} {met}</span>
          <span className="unit-results-count not_yet">{t('unitResults.counts.notYet')} {notYet}</span>
          <span className="unit-results-count insufficient">
            {t('unitResults.counts.insufficient')} {insufficient}
          </span>
          <span className="unit-results-count no_evidence">
            {t('unitResults.counts.noEvidence')} {noEvidence}
          </span>
        </div>
      </header>

      {assessed === 0 ? (
        <p className="unit-results-muted">{t('unitResults.decision.noEvidenceYet')}</p>
      ) : (
        <p className={`unit-results-decision-text ${decision.tone}`}>
          <span className="unit-results-decision-label">{t('unitResults.decision.title')}:</span>{' '}
          {t(decision.labelKey)}
        </p>
      )}

      {assessed > 0 && <ItemAnalysisPanel items={summary?.itemAnalysis} t={t} />}

      {cycle && (
        <div className="unit-results-cycle">
          <p className="unit-results-cycle-recorded">
            <span className="unit-results-decision-label">{t('unitResults.cycle.label')}:</span>{' '}
            {t(decisionPresentation(cycle.decision).labelKey)}
          </p>
          {cycle.status === 'open' && cycle.outcomes && (
            <>
              <p className="unit-results-cycle-counts">
                {t('unitResults.cycle.supported')} {cycle.outcomes.counts.supported}
                {' · '}
                {t('unitResults.cycle.outcome.met')} {cycle.outcomes.counts.metAfterSupport}
                {' · '}
                {t('unitResults.cycle.outcome.stillNotYet')} {cycle.outcomes.counts.stillNotYet}
                {cycle.outcomes.counts.practiceNotDone > 0 && (
                  <> {' · '} {t('unitResults.cycle.outcome.practiceNotDone')} {cycle.outcomes.counts.practiceNotDone}</>
                )}
                {cycle.outcomes.counts.noNewEvidence > 0 && (
                  <> {' · '} {t('unitResults.cycle.outcome.noNewEvidence')} {cycle.outcomes.counts.noNewEvidence}</>
                )}
              </p>
              {cycle.outcomes.readyToClose && (
                <div className="unit-results-cycle-actions">
                  <span className="unit-results-cycle-ready">{t('unitResults.cycle.readyToClose')}</span>
                  <button
                    type="button"
                    className="teacher-ae-btn"
                    onClick={() => onCloseCycle?.(cycle)}
                    disabled={busy}
                  >
                    {t('unitResults.cycle.close')}
                  </button>
                </div>
              )}
            </>
          )}
          {cycle.status === 'open' && !cycle.outcomes && (
            <p className="unit-results-cycle-counts">
              {t('unitResults.cycle.beforeAfter', {
                before: cycle.baseline?.notYetCount ?? 0,
                now: notYet
              })}
            </p>
          )}
        </div>
      )}

      {readOnly ? (
        <p className="unit-results-muted">{t('unitResults.all.recordHint')}</p>
      ) : (
        assessed > 0 && (
          <div
            className="unit-results-decisions-actions"
            role="group"
            aria-label={t('unitResults.decisions.groupLabel', { code })}
          >
            <button
              type="button"
              className="teacher-ae-btn unit-results-choice"
              onClick={() => onDecide('move_on', [])}
              disabled={!canChoose}
            >
              {t('unitResults.decisions.moveOn')}
            </button>
            <button
              type="button"
              className={`teacher-ae-btn unit-results-choice${supportOpen ? ' active' : ''}`}
              onClick={() => (supportOpen ? setSupportOpen(false) : openSupport())}
              disabled={!canChoose || notYet === 0}
              aria-expanded={supportOpen}
            >
              {t('unitResults.decisions.support')}
            </button>
            <button
              type="button"
              className="teacher-ae-btn unit-results-choice"
              onClick={() => onDecide('reteach', (Array.isArray(students) ? students : []).map((student) => student.id))}
              disabled={!canChoose || notYet === 0}
            >
              {t('unitResults.decisions.reteach')}
            </button>
          </div>
        )
      )}

      {supportOpen && !readOnly && (
        <div className="unit-results-support">
          <p className="unit-results-support-hint">{t('unitResults.decisions.supportHint')}</p>
          <ul className="unit-results-support-list">
            {notYetStudents.map((student) => (
              <li key={student.id}>
                <label className="unit-results-support-item">
                  <input
                    type="checkbox"
                    checked={selectedIds.includes(student.id)}
                    onChange={() => toggleStudent(student.id)}
                  />
                  <span>{student.name}</span>
                </label>
              </li>
            ))}
          </ul>
          <div className="unit-results-support-actions">
            <button
              type="button"
              className="teacher-ae-btn"
              onClick={recordSupport}
              disabled={busy || selectedIds.length === 0}
            >
              {t('unitResults.decisions.recordSupport')}
            </button>
            <button
              type="button"
              className="teacher-ae-btn"
              onClick={() => setSupportOpen(false)}
              disabled={busy}
            >
              {t('unitResults.decisions.cancel')}
            </button>
          </div>
        </div>
      )}

      {!readOnly && (onExplain || (onMakeGroup && notYetStudents.length > 0)) && (
        <div className="unit-results-explain">
          {onExplain && assessed > 0 && (
            <button type="button" className="teacher-ae-btn" onClick={onExplain} disabled={busy}>
              {t('aiExplain.button')}
            </button>
          )}
          {onMakeGroup && notYetStudents.length > 0 && (
            <button type="button" className="teacher-ae-btn" onClick={onMakeGroup} disabled={busy}>
              {t('liveGroup.button')}
            </button>
          )}
        </div>
      )}

      {notYet > 0 && !readOnly && cycle?.status === 'open' && reteach && (
        <ReteachActionMenu
          t={t}
          busy={reteach.busy}
          onBuildPack={reteach.onBuildPack}
          onCopyPrompt={reteach.onCopyPrompt}
          onPlanLesson={reteach.onPlanLesson}
          onAssignPractice={reteach.onAssignPractice}
          onScheduleRecheck={reteach.onScheduleRecheck}
        />
      )}
    </article>
  );
};

export default StandardDecisionCard;
