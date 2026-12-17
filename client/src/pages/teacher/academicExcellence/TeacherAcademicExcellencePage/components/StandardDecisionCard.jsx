import { useState } from 'react';
import {
  HiOutlineArrowRight,
  HiOutlineClock,
  HiOutlineRefresh,
  HiOutlineSparkles,
  HiOutlineUser,
  HiOutlineUserGroup,
  HiStar
} from 'react-icons/hi';
import ItemAnalysisPanel from './ItemAnalysisPanel';
import {
  decisionPresentation,
  sourceDisplayTitle,
  sourceTypeLabelKey
} from '../utils/unitResultsPresentation';
import {
  PRIMARY_ACTION_LABEL_KEYS,
  RESPONSE_ACTION_LABEL_KEYS,
  primaryActionFor,
  responseActionsFor,
  stillNotYetAfterRecheck,
  summaryCounts
} from '../utils/decisionQueue';

const RESPONSE_ICONS = {
  whole_class: HiOutlineRefresh,
  small_group: HiOutlineUserGroup,
  individual: HiOutlineUser,
  move_on: HiOutlineArrowRight,
  extend: HiOutlineSparkles,
  none: HiOutlineClock
};

const formatFollowUpDate = (value, language) => {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) return '';
  try {
    return new Intl.DateTimeFormat(language || 'en', {
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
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
  hideReadOnlyHint = false,
  busy = false,
  language = 'en',
  onDecide,
  onUndo,
  onCloseCycle,
  onExplain,
  aiExplainOn = false,
  aiExplainBusy = false,
  onToggleAiExplain,
  onMakeGroup,
  onAssignPractice,
  onAcceptAnswer,
  onOpenStudent,
  onFlagQuestion,
  onUnflagQuestion,
  questionFlagBusyKey = '',
  reteach,
  oneTap = null
}) => {
  const [supportOpen, setSupportOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [addIds, setAddIds] = useState([]);
  const [selectedIds, setSelectedIds] = useState([]);
  const [note, setNote] = useState('');
  const [followUpDate, setFollowUpDate] = useState('');

  const { met, notYet, approaching, insufficient, noEvidence, assessed, total: splitTotal } = summaryCounts(summary);
  const decision = decisionPresentation(summary?.decision);
  const contributingSources = Array.isArray(summary?.sources) ? summary.sources : [];
  const standardCodes = [standard?.code || standard?.name || ''].filter(Boolean);
  const splitSegments = [
    { tone: 'met', value: met },
    { tone: 'not_yet', value: notYet },
    { tone: 'approaching', value: approaching },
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
  // New scoring only: students between Not yet and Meets get extra practice,
  // and the Not yet group's most-missed questions are shown before planning.
  const approachingStudents = (summary?.approachingStudentIds || []).map((id) => ({
    id: String(id),
    name: studentsById.get(String(id))?.name || String(id)
  }));
  const mostMissed = Array.isArray(summary?.mostMissed) ? summary.mostMissed : [];
  const noEvidenceStudents = (summary?.noEvidenceStudentIds || []).map((id) => ({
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

  const recordSupport = async () => {
    if (selectedIds.length === 0 || busy) return;
    const saved = await onDecide('support', selectedIds, note, followUpDate);
    if (saved === true) {
      setNote('');
      setFollowUpDate('');
      setSupportOpen(false);
    }
  };

  const canRespond = !readOnly && assessed > 0;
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
  // One-tap respond (new scoring) replaces the separate "build pack" step on
  // the card while its draft is offered.
  const oneTapState = oneTap?.state || 'off';
  const oneTapLeads = ['start', 'review', 'redraft'].includes(oneTapState);
  const bottomPrimary = ['build_pack', 'close_cycle', 'make_group'].includes(primary)
    && !(oneTapLeads && primary === 'build_pack')
    ? primary
    : null;
  const addable = Array.isArray(oneTap?.addable) ? oneTap.addable : [];
  const toggleAdd = (studentId) => {
    setAddIds((previous) => (
      previous.includes(studentId)
        ? previous.filter((id) => id !== studentId)
        : [...previous, studentId]
    ));
  };
  const submitAdd = async () => {
    if (addIds.length === 0 || oneTap?.busy) return;
    const saved = await oneTap?.onAddStudents?.(addIds);
    if (saved === true) {
      setAddIds([]);
      setAddOpen(false);
    }
  };
  const actionBar = responseActionsFor({ summary, cycle });
  const showActionBar = canRespond
    && Boolean(actionBar.accept || actionBar.alternatives.length > 0 || notYetStudents.length > 0);

  const idsForDecision = (decision) => {
    if (decision === 'move_on' || decision === 'extend') return [];
    if (decision === 'whole_class') return allStudentIds;
    return notYetStudents.map((student) => student.id);
  };

  const runDecision = async (decision) => {
    if (!decision || busy) return;
    const saved = await onDecide?.(decision, idsForDecision(decision), note, followUpDate);
    if (saved === true) {
      setNote('');
      setFollowUpDate('');
    }
  };

  const runPrimary = () => {
    if (bottomPrimary === 'close_cycle') { onCloseCycle?.(cycle); return; }
    if (bottomPrimary === 'build_pack') { reteach?.onBuildPack?.(); return; }
    if (bottomPrimary === 'make_group') { onMakeGroup?.(); }
  };

  // Everything the card can do beyond the response bar, minus whatever became
  // the main button.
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
  if (onMakeGroup && notYetStudents.length > 0 && primary !== 'make_group') {
    moreActions.push({ key: 'group', labelKey: 'liveGroup.button', onClick: onMakeGroup });
  }
  const hasMore = moreActions.length > 0;
  const showActions = !readOnly && Boolean(bottomPrimary || hasMore);
  const showUndo = !readOnly && Boolean(cycle?.id) && Boolean(onUndo);

  return (
    <article className="unit-results-decision-card" id={`ae-decision-${standard.id}`}>
      <div className="unit-results-sticky">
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

      {showActionBar && (
        <div
          className="unit-results-actionbar"
          role="group"
          aria-label={t('responses.actions.groupLabel')}
        >
          <div className="unit-results-actionbar-buttons">
            {actionBar.accept && (
              <button
                type="button"
                className="teacher-ae-btn primary unit-results-actionbar-accept"
                disabled={busy || (actionBar.accept !== 'move_on' && actionBar.accept !== 'extend' && notYet === 0)}
                onClick={() => runDecision(actionBar.accept)}
              >
                {t('responses.actions.accept', {
                  label: t(RESPONSE_ACTION_LABEL_KEYS[actionBar.accept])
                })}
              </button>
            )}
            {actionBar.alternatives.map((decision) => (
              <button
                key={decision}
                type="button"
                className="teacher-ae-btn unit-results-actionbar-btn"
                disabled={busy || (decision !== 'move_on' && decision !== 'extend' && notYet === 0)}
                onClick={() => runDecision(decision)}
              >
                {t(RESPONSE_ACTION_LABEL_KEYS[decision])}
              </button>
            ))}
            {notYetStudents.length > 0 && !supportOpen && (
              <button
                type="button"
                className="unit-results-actionbar-pick"
                disabled={busy}
                onClick={openSupport}
              >
                {t('responses.actions.chooseStudents')}
              </button>
            )}
          </div>
        </div>
      )}
      </div>

      {showActionBar && (
        <div className="unit-results-actionbar unit-results-actionbar-extra">
          <div className="unit-results-actionbar-fields">
            <label className="unit-results-actionbar-field">
              <span>{t('responses.followUp.label')}</span>
              <input
                type="date"
                className="unit-results-actionbar-date"
                value={followUpDate}
                disabled={busy}
                onChange={(event) => setFollowUpDate(event.target.value)}
              />
            </label>
            <label className="unit-results-actionbar-field unit-results-actionbar-note">
              <span>{t('responses.note.label')}</span>
              <textarea
                className="unit-results-note-input"
                rows={1}
                maxLength={500}
                value={note}
                disabled={busy}
                onChange={(event) => setNote(event.target.value)}
                placeholder={t('responses.note.placeholder')}
              />
            </label>
          </div>
        </div>
      )}

      {contributingSources.length > 0 && (
        <div className="unit-results-sources-from">
          <p className="unit-results-sources-from-label">{t('unitResults.sources.fromLabel')}</p>
          <ul className="unit-results-sources-from-list">
            {contributingSources.map((source) => (
              <li key={`${source.sourceType}:${source.sourceId}`}>
                <span className="unit-results-source-type">
                  {t(sourceTypeLabelKey(source.sourceType))}
                </span>{' '}
                <span className="unit-results-source-title" dir="auto">
                  {sourceDisplayTitle({ source, t, language, standardCodes })}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {(notYetStudents.length > 0 || approachingStudents.length > 0 || noEvidenceStudents.length > 0) && (
        <section className="unit-results-students" aria-label={t('responses.students.title')}>
          {notYetStudents.length > 0 && (
            <div className="unit-results-students-group">
              <p className="unit-results-students-title">
                {t('responses.students.notYetTitle', { n: notYetStudents.length })}
              </p>
              <ul className="unit-results-chips">
                {notYetStudents.map((student) => (
                  <li key={student.id} className="unit-results-chip not_yet">{student.name}</li>
                ))}
              </ul>
              {!readOnly && (onMakeGroup || onAssignPractice) && (
                <div className="unit-results-students-actions">
                  {onMakeGroup && (
                    <button
                      type="button"
                      className="teacher-ae-btn"
                      disabled={busy}
                      onClick={() => onMakeGroup()}
                      title={t('liveGroup.title')}
                    >
                      {t('responses.students.createGroup')}
                    </button>
                  )}
                  {onAssignPractice && (
                    <button
                      type="button"
                      className="teacher-ae-btn"
                      disabled={busy}
                      onClick={() => onAssignPractice()}
                    >
                      {t('responses.students.assignPractice')}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
          {approachingStudents.length > 0 && (
            <div className="unit-results-students-group">
              <p className="unit-results-students-title">
                {t('responses.students.approachingTitle', { n: approachingStudents.length })}
              </p>
              <ul className="unit-results-chips">
                {approachingStudents.map((student) => (
                  <li key={student.id} className="unit-results-chip approaching">{student.name}</li>
                ))}
              </ul>
              <p className="unit-results-students-hint">{t('responses.students.approachingHint')}</p>
            </div>
          )}
          {noEvidenceStudents.length > 0 && (
            <div className="unit-results-students-group">
              <p className="unit-results-students-title">
                {t('responses.students.needsAssessmentTitle', { n: noEvidenceStudents.length })}
              </p>
              <ul className="unit-results-chips">
                {noEvidenceStudents.map((student) => (
                  <li key={student.id} className="unit-results-chip no_evidence">{student.name}</li>
                ))}
              </ul>
              <p className="unit-results-students-hint">{t('responses.students.needsAssessmentHint')}</p>
            </div>
          )}
        </section>
      )}

      {why && (
        <p className="unit-results-why">
          <span className="unit-results-why-label">{t('responses.whyLabel')}</span>{' '}
          {t(why.key, why.values)}
          {why.rule && (
            <>
              {' '}
              {t(why.rule.key, why.rule.values)}
              {' '}
              {t('responses.why.rule.notSecure', why.rule.values)}
            </>
          )}
        </p>
      )}

      {mostMissed.length > 0 && notYetStudents.length > 0 && (
        <section className="unit-results-most-missed" aria-label={t('responses.mostMissed.title')}>
          <p className="unit-results-students-title">
            {t('responses.mostMissed.title', { n: notYetStudents.length })}
          </p>
          <ol className="unit-results-most-missed-list">
            {mostMissed.map((item) => (
              <li key={`${item.sourceType}:${item.sourceId}:${item.questionKey}`}>
                <span className="unit-results-most-missed-count">
                  {t('responses.mostMissed.count', { missed: item.missed, answered: item.answered })}
                </span>{' '}
                <span dir="auto">
                  {item.questionText
                    || t('responses.mostMissed.question', {
                      number: item.questionNumber ?? item.questionKey
                    })}
                </span>
                {item.sourceTitle && (
                  <span className="unit-results-most-missed-source" dir="auto"> · {item.sourceTitle}</span>
                )}
              </li>
            ))}
          </ol>
          <p className="unit-results-students-hint">{t('responses.mostMissed.hint')}</p>
        </section>
      )}

      {assessed > 0 && (onToggleAiExplain || onExplain) && (
        <div className="ae-ai-explain">
          {onToggleAiExplain && (
            <label className="ae-ai-explain-toggle">
              <input
                type="checkbox"
                checked={aiExplainOn}
                disabled={aiExplainBusy}
                onChange={(event) => onToggleAiExplain(event.target.checked)}
              />
              <span>{t('aiExplain.toggle')}</span>
            </label>
          )}
          {onToggleAiExplain && <p className="ae-drawer-muted">{t('aiExplain.hint')}</p>}
          {onExplain && (
            <button
              type="button"
              className="teacher-ae-btn ae-ai-explain-button"
              disabled={busy}
              onClick={onExplain}
            >
              {t('aiExplain.button')}
            </button>
          )}
        </div>
      )}

      {assessed > 0 && (
        <ItemAnalysisPanel
          items={summary?.itemAnalysis}
          students={students}
          t={t}
          readOnly={readOnly}
          onAcceptAnswer={onAcceptAnswer}
          onOpenStudent={onOpenStudent}
          onFlagQuestion={onFlagQuestion}
          onUnflagQuestion={onUnflagQuestion}
          questionFlagBusyKey={questionFlagBusyKey}
        />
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
          {cycle.followUpDate && (
            <p className="unit-results-cycle-note">
              <span className="unit-results-decision-label">{t('responses.followUp.recorded')}:</span>{' '}
              {formatFollowUpDate(cycle.followUpDate, language)}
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
          {showUndo && (
            <div className="unit-results-cycle-actions">
              <button
                type="button"
                className="teacher-ae-btn unit-results-cycle-undo"
                disabled={busy}
                onClick={() => onUndo?.(cycle)}
              >
                {t('responses.actions.undo')}
              </button>
            </div>
          )}
        </div>
      )}

      {cycle?.status === 'open' && afterRecheckNotYet > 0 && (
        <div className="unit-results-recheck-next">
          <p>{t('responses.afterRecheck.line', { n: afterRecheckNotYet })}</p>
        </div>
      )}

      {oneTapState !== 'off' && (
        <div className="unit-results-one-tap">
          {oneTapState === 'start' && (
            <>
              <button
                type="button"
                className="teacher-ae-btn primary"
                onClick={() => oneTap?.onStart?.()}
                disabled={busy || oneTap?.busy}
              >
                {oneTap?.busy
                  ? t('oneTap.drafting')
                  : t('oneTap.start', { count: notYetStudents.length })}
              </button>
              <p className="unit-results-muted">{t('oneTap.startHint')}</p>
            </>
          )}
          {oneTapState === 'review' && (
            <>
              <button
                type="button"
                className="teacher-ae-btn primary"
                onClick={() => oneTap?.onReview?.()}
                disabled={busy || oneTap?.busy}
              >
                {t('oneTap.review')}
              </button>
              <p className="unit-results-muted">{t('oneTap.reviewWaiting')}</p>
            </>
          )}
          {oneTapState === 'redraft' && (
            <>
              <button
                type="button"
                className="teacher-ae-btn primary"
                onClick={() => oneTap?.onRedraft?.()}
                disabled={busy || oneTap?.busy}
              >
                {oneTap?.busy ? t('oneTap.drafting') : t('oneTap.redraft')}
              </button>
              <p className="unit-results-muted">{t('oneTap.redraftHint')}</p>
            </>
          )}
          {oneTap?.onBuildLesson && oneTapState !== 'running' && (
            <button
              type="button"
              className="teacher-ae-btn"
              onClick={() => oneTap.onBuildLesson()}
              disabled={busy}
              title={t('oneTap.buildLessonHint')}
            >
              {t('oneTap.buildLesson')}
            </button>
          )}
          {oneTapState !== 'start' && addable.length > 0 && oneTap?.onAddStudents && (
            <div className="unit-results-one-tap-add">
              {!addOpen ? (
                <button
                  type="button"
                  className="teacher-ae-btn"
                  onClick={() => { setAddIds([]); setAddOpen(true); }}
                  disabled={busy || oneTap?.busy}
                >
                  {t('oneTap.addStudents', { count: addable.length })}
                </button>
              ) : (
                <div className="unit-results-support">
                  <p className="unit-results-support-hint">{t('oneTap.addHint')}</p>
                  <ul className="unit-results-support-list">
                    {addable.map((student) => (
                      <li key={student.id}>
                        <label className="unit-results-support-item">
                          <input
                            type="checkbox"
                            checked={addIds.includes(student.id)}
                            onChange={() => toggleAdd(student.id)}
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
                      onClick={submitAdd}
                      disabled={oneTap?.busy || addIds.length === 0}
                    >
                      {t('oneTap.addConfirm', { count: addIds.length })}
                    </button>
                    <button
                      type="button"
                      className="teacher-ae-btn"
                      onClick={() => setAddOpen(false)}
                      disabled={oneTap?.busy}
                    >
                      {t('unitResults.decisions.cancel')}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {readOnly && !hideReadOnlyHint ? (
        <p className="unit-results-muted">{t('unitResults.all.recordHint')}</p>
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

      {showActions && (
        <div className="unit-results-card-actions">
          {bottomPrimary && (
            <button
              type="button"
              className="teacher-ae-btn primary unit-results-card-primary"
              onClick={runPrimary}
              disabled={busy}
            >
              {t(PRIMARY_ACTION_LABEL_KEYS[bottomPrimary] || 'unitResults.decisions.moveOn')}
            </button>
          )}
          {hasMore && (
            <details className="unit-results-more">
              <summary className="teacher-ae-btn unit-results-more-toggle">
                {t('responses.more')}
              </summary>
              <div className="unit-results-more-menu">
                <p className="unit-results-more-group">{t('unitResults.next.title')}</p>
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
