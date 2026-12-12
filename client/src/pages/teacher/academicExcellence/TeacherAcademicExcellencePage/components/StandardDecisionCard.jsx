import { useState } from 'react';
import {
  HiOutlineArrowRight,
  HiOutlineClock,
  HiOutlineRefresh,
  HiOutlineUser,
  HiOutlineUserGroup,
  HiStar
} from 'react-icons/hi';
import ItemAnalysisPanel from './ItemAnalysisPanel';
import { decisionPresentation } from '../utils/unitResultsPresentation';
import {
  PRIMARY_ACTION_LABEL_KEYS,
  primaryActionFor,
  stillNotYetAfterRecheck
} from '../utils/decisionQueue';

const RESPONSE_ICONS = {
  whole_class: HiOutlineRefresh,
  small_group: HiOutlineUserGroup,
  individual: HiOutlineUser,
  move_on: HiOutlineArrowRight,
  none: HiOutlineClock
};

const StandardDecisionCard = ({
  standard,
  summary,
  students = [],
  t,
  cycle,
  lane = '',
  why = null,
  recheckUse = null,
  readOnly = false,
  hasUnits = true,
  busy = false,
  onDecide,
  onCloseCycle,
  onExplain,
  onMakeGroup,
  reteach
}) => {
  const [supportOpen, setSupportOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);
  const [note, setNote] = useState('');

  const met = summary?.met ?? 0;
  const notYet = summary?.notYet ?? 0;
  const insufficient = summary?.insufficient ?? 0;
  const noEvidence = summary?.noEvidence ?? 0;
  const assessed = met + notYet;
  const decision = decisionPresentation(summary?.decision);
  const splitTotal = met + notYet + insufficient + noEvidence;
  const splitSegments = [
    { tone: 'met', value: met },
    { tone: 'not_yet', value: notYet },
    { tone: 'insufficient', value: insufficient },
    { tone: 'no_evidence', value: noEvidence }
  ].filter((segment) => segment.value > 0);
  const ResponseIcon = RESPONSE_ICONS[decision.tone] || HiOutlineClock;

  const studentsById = new Map(
    (Array.isArray(students) ? students : []).map((student) => [String(student.id), student])
  );
  const notYetStudents = (summary?.notYetStudentIds || []).map((id) => ({
    id: String(id),
    name: studentsById.get(String(id))?.name || String(id)
  }));
  const allStudentIds = (Array.isArray(students) ? students : []).map((student) => student.id);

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
    onDecide('support', selectedIds, note);
    setSupportOpen(false);
  };

  const canChoose = !readOnly && assessed > 0 && !busy;
  const hasCycle = Boolean(cycle);
  // A re-check already happened and students are still not yet: another pack of
  // the same kind is the weakest suggestion, so the card offers a teacher-led
  // live group first. The pack stays available under More; the teacher decides.
  const afterRecheckNotYet = cycle?.status === 'open' ? stillNotYetAfterRecheck(cycle).length : 0;
  const recheckExhausted = Boolean(recheckUse?.exhausted);
  const suggestDifferentHelp = !readOnly
    && lane === 'support_running'
    && afterRecheckNotYet > 0
    && Boolean(onMakeGroup);
  const primary = readOnly
    ? null
    : (suggestDifferentHelp ? 'make_group' : primaryActionFor({ lane, decision: summary?.decision }));

  const runPrimary = () => {
    if (primary === 'close_cycle') { onCloseCycle?.(cycle); return; }
    if (primary === 'build_pack') { reteach?.onBuildPack?.(); return; }
    if (primary === 'make_group') { onMakeGroup?.(); return; }
    if (primary === 'support') { openSupport(); return; }
    if (primary === 'move_on') { onDecide('move_on', [], note); return; }
    if (primary === 'reteach') { onDecide('reteach', allStudentIds, note); }
  };

  // Everything the card can do, minus whatever became the main button.
  const moreDecisions = [
    { kind: 'move_on', labelKey: 'unitResults.decisions.moveOn' },
    { kind: 'support', labelKey: 'unitResults.decisions.support' },
    { kind: 'reteach', labelKey: 'unitResults.decisions.reteach' }
  ].filter((choice) => choice.kind !== primary);
  const moreActions = [];
  if (reteach) {
    if (primary !== 'build_pack') {
      moreActions.push({ key: 'pack', labelKey: 'supportPack.build', titleKey: 'unitResults.next.buildPack', onClick: reteach.onBuildPack });
    }
    moreActions.push({ key: 'prompt', labelKey: 'prompt.menuButton', titleKey: 'unitResults.next.copyPrompt', onClick: reteach.onCopyPrompt });
    moreActions.push({ key: 'lesson', labelKey: 'reteach.planLesson', titleKey: 'unitResults.next.planLesson', onClick: reteach.onPlanLesson });
    moreActions.push({ key: 'practice', labelKey: 'reteach.assignPractice', titleKey: 'unitResults.next.assignPractice', onClick: reteach.onAssignPractice });
    moreActions.push({
      key: 'recheck',
      labelKey: 'reteach.scheduleRecheck',
      titleKey: 'unitResults.next.scheduleRecheck',
      onClick: reteach.onScheduleRecheck,
      disabled: recheckExhausted,
      disabledTitleKey: 'responses.afterRecheck.limitTitle'
    });
  }
  if (onExplain && assessed > 0) {
    moreActions.push({ key: 'explain', labelKey: 'aiExplain.button', onClick: onExplain });
  }
  if (onMakeGroup && notYetStudents.length > 0 && primary !== 'make_group') {
    moreActions.push({ key: 'group', labelKey: 'liveGroup.button', onClick: onMakeGroup });
  }
  const hasMore = (canChoose && moreDecisions.length > 0) || moreActions.length > 0;
  const showActions = !readOnly && Boolean(primary || hasMore);

  return (
    <article className="unit-results-decision-card" id={`ae-decision-${standard.id}`}>
      <header className="unit-results-decision-header">
        <h3 className="unit-results-decision-title">
          {standard.isPriority && (
            <HiStar className="unit-results-star" aria-label={t('unitResults.priority')} />
          )}
          <span className="unit-results-decision-code">{standard.code || standard.name}</span>
          {standard.code && standard.name && (
            <>
              <span className="unit-results-decision-sep" aria-hidden="true">·</span>
              <span className="unit-results-decision-name">{standard.name}</span>
            </>
          )}
        </h3>
        <div className="unit-results-counts">
          {met > 0 && (
            <span className="unit-results-count met">{t('unitResults.counts.met')} {met}</span>
          )}
          {notYet > 0 && (
            <span className="unit-results-count not_yet">{t('unitResults.counts.notYet')} {notYet}</span>
          )}
          {insufficient > 0 && (
            <span className="unit-results-count insufficient">
              {t('unitResults.counts.insufficient')} {insufficient}
            </span>
          )}
          {noEvidence > 0 && (
            <span className="unit-results-count no_evidence">
              {t('unitResults.counts.noEvidence')} {noEvidence}
            </span>
          )}
        </div>
      </header>

      {splitTotal > 0 && (
        <div
          className="unit-results-split"
          role="img"
          aria-label={t('unitResults.split.label', { met, notYet, insufficient, noEvidence })}
        >
          {splitSegments.map((segment) => (
            <span
              key={segment.tone}
              className={`unit-results-split-part is-${segment.tone}`}
              style={{ width: `${(segment.value / splitTotal) * 100}%` }}
            />
          ))}
        </div>
      )}

      {assessed === 0 ? (
        <p className="unit-results-muted">{t('unitResults.decision.noEvidenceYet')}</p>
      ) : (
        <div className={`unit-results-response-callout tone-${decision.tone}`}>
          <span className="unit-results-response-icon" aria-hidden="true">
            <ResponseIcon />
          </span>
          <div className="unit-results-response-body">
            <div className="unit-results-response-top">
              <span className="unit-results-response-label">{t('unitResults.decision.title')}</span>
              <span className={`unit-results-response-tag tone-${decision.tone}`}>
                {t(`unitResults.responseTag.${decision.tone}`)}
              </span>
            </div>
            <p className="unit-results-response-text">{t(decision.labelKey)}</p>
          </div>
        </div>
      )}

      {why && (
        <p className="unit-results-why">
          <span className="unit-results-why-label">{t('responses.whyLabel')}</span>{' '}
          {t(why.key, why.values)}
        </p>
      )}

      {assessed > 0 && (
        <ItemAnalysisPanel items={summary?.itemAnalysis} students={students} t={t} />
      )}

      {cycle && (
        <div className="unit-results-cycle">
          <p className="unit-results-cycle-recorded">
            <span className="unit-results-decision-label">{t('unitResults.cycle.label')}:</span>{' '}
            {t(decisionPresentation(cycle.decision).labelKey)}
          </p>
          {cycle.decisionNote && (
            <p className="unit-results-cycle-note">
              <span className="unit-results-decision-label">{t('responses.note.staffNote')}:</span>{' '}
              {cycle.decisionNote}
            </p>
          )}
          {cycle.status === 'open' && cycle.outcomes && (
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
          )}
          {cycle.status === 'open' && !cycle.outcomes && (
            <p className="unit-results-cycle-counts">
              {t('unitResults.cycle.beforeAfter', {
                before: cycle.baseline?.notYetCount ?? 0,
                now: notYet
              })}
            </p>
          )}
          {cycle.status === 'open' && cycle.outcomes?.readyToClose && (
            <p className="unit-results-cycle-ready">{t('unitResults.cycle.readyToClose')}</p>
          )}
          {cycle.status === 'open' && recheckExhausted && (
            <p className="unit-results-cycle-limit">
              {t('responses.afterRecheck.limit', { used: recheckUse.used, max: recheckUse.cap })}
            </p>
          )}
        </div>
      )}

      {cycle?.status === 'open' && afterRecheckNotYet > 0 && (
        <div className="unit-results-recheck-next">
          <p>{t('responses.afterRecheck.line', { n: afterRecheckNotYet })}</p>
        </div>
      )}

      {readOnly ? (
        <p className="unit-results-muted">
          {t(hasUnits ? 'unitResults.all.recordHint' : 'unitResults.all.recordHintNoUnit')}
        </p>
      ) : null}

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

      {canChoose && (
        <label className="unit-results-note">
          <span className="unit-results-note-label">{t('responses.note.label')}</span>
          <textarea
            className="unit-results-note-input"
            rows={2}
            maxLength={500}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder={t('responses.note.placeholder')}
          />
        </label>
      )}

      {showActions && (
        <div className="unit-results-card-actions">
          {primary && (
            <button
              type="button"
              className="teacher-ae-btn primary unit-results-card-primary"
              onClick={runPrimary}
              disabled={busy || (
                primary !== 'close_cycle'
                && primary !== 'build_pack'
                && primary !== 'make_group'
                && !canChoose
              )}
            >
              {t(PRIMARY_ACTION_LABEL_KEYS[primary] || 'unitResults.decisions.moveOn')}
            </button>
          )}
          {hasMore && (
            <details className="unit-results-more">
              <summary className="teacher-ae-btn unit-results-more-toggle">
                {t('responses.more')}
              </summary>
              <div className="unit-results-more-menu">
                {canChoose && moreDecisions.length > 0 && (
                  <>
                    <p className="unit-results-more-group">{t('unitResults.decisions.title')}</p>
                    {moreDecisions.map((choice) => (
                      <button
                        key={choice.kind}
                        type="button"
                        className="unit-results-more-item"
                        disabled={busy || (choice.kind !== 'move_on' && notYet === 0)}
                        onClick={() => {
                          if (choice.kind === 'support') openSupport();
                          else if (choice.kind === 'reteach') onDecide('reteach', allStudentIds, note);
                          else onDecide('move_on', [], note);
                        }}
                      >
                        {t(choice.labelKey)}
                      </button>
                    ))}
                  </>
                )}
                {moreActions.length > 0 && (
                  <>
                    {hasCycle && (
                      <p className="unit-results-more-group">{t('unitResults.next.title')}</p>
                    )}
                    {moreActions.map((action) => (
                      <button
                        key={action.key}
                        type="button"
                        className="unit-results-more-item"
                        title={action.disabled
                          ? t(action.disabledTitleKey)
                          : (action.titleKey ? t(action.titleKey) : undefined)}
                        disabled={busy || action.disabled}
                        onClick={action.onClick}
                      >
                        {t(action.labelKey)}
                      </button>
                    ))}
                  </>
                )}
              </div>
            </details>
          )}
        </div>
      )}

      {!readOnly && assessed > 0 && (
        <p className="unit-results-choices-hint">{t('unitResults.decisions.hint')}</p>
      )}
    </article>
  );
};

export default StandardDecisionCard;
