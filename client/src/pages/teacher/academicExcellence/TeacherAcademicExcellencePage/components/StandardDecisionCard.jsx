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
  RESPONSE_ACTION_LABEL_KEYS,
  primaryActionFor,
  responseActionsFor,
  runningStage,
  stillNotYetAfterRecheck,
  summaryCounts
} from '../utils/decisionQueue';
import { oldResultDays } from '../../../../../utils/resultAge';
import { practiceSentence } from '../utils/skillpathPractice';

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
  practiceFor,
  t,
  cycle,
  lane = '',
  why = null,
  recheckUse = null,
  readOnly = false,
  readOnlyText = '',
  busy = false,
  language = 'en',
  onDecide,
  onUndo,
  onCloseCycle,
  onExplain,
  aiExplainOn = false,
  aiExplainBusy = false,
  onToggleAiExplain,
  onGivePractice,
  onTeachAgain,
  onQuickCheck,
  onAssess,
  onCopyPrompt,
  lastResultAt = null,
  staleWeeks,
  onCopyStandardPrompt,
  onAcceptAnswer,
  onOpenStudent,
  onFlagQuestion,
  onUnflagQuestion,
  questionFlagBusyKey = ''
}) => {
  const [supportOpen, setSupportOpen] = useState(false);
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
  // Free practice beside the name helps choose between more practice and
  // teaching it again.
  const withPractice = (student) => {
    const practice = practiceFor?.(student.id);
    if (!practice || practice.answered === 0) return student.name;
    return <>{student.name} <small className="unit-results-chip-practice">{t('unitResults.skillpath.inChip', { text: practiceSentence(practice, t) })}</small></>;
  };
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

  const stage = lane === 'support_running' ? runningStage(cycle) : '';
  const canRespond = !readOnly && assessed > 0;
  const oldDays = assessed > 0 ? oldResultDays(lastResultAt, { weeks: staleWeeks }) : 0;
  const afterRecheckNotYet = cycle?.status === 'open' ? stillNotYetAfterRecheck(cycle).length : 0;
  const recheckExhausted = Boolean(recheckUse?.exhausted);
  const primary = readOnly && lane !== 'ready_to_close'
    ? null
    : primaryActionFor({ lane, decision: summary?.decision, againCount: afterRecheckNotYet });
  const actionBar = responseActionsFor({ summary, cycle });
  // Moving on is one of the three main buttons, so it is not offered twice.
  const plans = [actionBar.accept, ...actionBar.alternatives].filter((plan) => plan && plan !== 'move_on');
  const hasStudentsToHelp = notYetStudents.length > 0;
  const mainButton = (action) => `${primary === action ? 'teacher-ae-btn-primary' : 'teacher-ae-btn'} unit-results-actionbar-btn`;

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

  const moreActions = [
    onQuickCheck && {
      key: 'recheck',
      labelKey: 'responses.verbs.quickCheck',
      onClick: onQuickCheck,
      disabled: recheckExhausted,
      disabledTitleKey: 'responses.afterRecheck.limitTitle'
    },
    onCopyPrompt && hasStudentsToHelp && {
      key: 'prompt',
      labelKey: 'prompt.menuButton',
      titleKey: 'unitResults.next.copyPrompt',
      onClick: onCopyPrompt
    }
  ].filter(Boolean);
  const hasMore = moreActions.length > 0;
  const canClose = primary === 'close_cycle';
  const showActions = canClose || (!readOnly && hasMore);
  const showUndo = Boolean(cycle?.id) && Boolean(onUndo);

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

      {stage && (
        <div className="unit-results-response-callout tone-running">
          <span className="unit-results-response-icon" aria-hidden="true">
            <HiOutlineUserGroup />
          </span>
          <div className="unit-results-response-body">
            <div className="unit-results-response-top">
              <span className="unit-results-response-label">{t('responses.lanes.supportRunning')}</span>
              <span className="unit-results-response-tag tone-running">{t(`responses.stage.${stage}`)}</span>
            </div>
            <p className="unit-results-response-text">{t(why.key, why.values)}</p>
          </div>
        </div>
      )}
      {!stage && (assessed === 0 ? (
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
            {summary?.assessOthersFirst && (
              <p className="unit-results-response-note">{t('responses.why.assessOthers', summary.assessOthersFirst)}</p>
            )}
            {oldDays > 0 && (
              <p className="unit-results-response-note is-old">
                <HiOutlineClock aria-hidden="true" /> {t('responses.oldResult', { count: oldDays })}
              </p>
            )}
          </div>
        </div>
      ))}

      {readOnly && readOnlyText && <p className="ae-no-unit-note" role="note">{readOnlyText}</p>}

      {canRespond && (
        <div
          className="unit-results-actionbar"
          role="group"
          aria-label={t('responses.actions.groupLabel')}
        >
          <div className="unit-results-actionbar-buttons">
            {hasStudentsToHelp && onGivePractice && (
              <button type="button" className={mainButton('practice')} disabled={busy} onClick={() => onGivePractice()}>
                {t('responses.verbs.practice')}
              </button>
            )}
            {hasStudentsToHelp && onTeachAgain && (
              <button type="button" className={mainButton('teach')} disabled={busy} onClick={onTeachAgain}>
                {t('responses.verbs.teach')}
              </button>
            )}
            <button type="button" className={mainButton('move_on')} disabled={busy} onClick={() => runDecision('move_on')}>
              {t('unitResults.decisions.moveOn')}
            </button>
          </div>
        </div>
      )}
      </div>

      {canRespond && plans.length > 0 && (
        <details className="unit-results-plan">
          <summary>{t('responses.verbs.planOnly')}</summary>
          <p className="unit-results-students-hint">{t('unitResults.decisions.hint')}</p>
          <div className="unit-results-actionbar-buttons">
            {plans.map((plan) => (
              <button
                key={plan}
                type="button"
                className="teacher-ae-btn unit-results-actionbar-btn"
                disabled={busy || (plan !== 'extend' && notYet === 0)}
                onClick={() => runDecision(plan)}
              >
                {t(RESPONSE_ACTION_LABEL_KEYS[plan])}
              </button>
            ))}
            {hasStudentsToHelp && !supportOpen && (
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
          {supportOpen && (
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
        </details>
      )}

      {lastResultAt && (
        <p className="unit-results-students-hint">
          {t('responses.lastResult', { date: formatFollowUpDate(lastResultAt, language) })}
        </p>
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
                  <li key={student.id} className="unit-results-chip not_yet">{withPractice(student)}</li>
                ))}
              </ul>
              {onCopyStandardPrompt && (
                <div className="unit-results-students-actions">
                  <button
                    type="button"
                    className="teacher-ae-btn"
                    onClick={() => onCopyStandardPrompt('not_yet', notYetStudents.length)}
                    title={t('standardPrompt.buttonHint')}
                  >
                    {t('standardPrompt.button')}
                  </button>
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
                  <li key={student.id} className="unit-results-chip approaching">{withPractice(student)}</li>
                ))}
              </ul>
              <p className="unit-results-students-hint">{t('responses.students.approachingHint')}</p>
              {!readOnly && onGivePractice && (
                <div className="unit-results-students-actions">
                  <button
                    type="button"
                    className="teacher-ae-btn"
                    disabled={busy}
                    aria-label={`${t('responses.verbs.practice')}: ${t('responses.students.approachingTitle', { n: approachingStudents.length })}`}
                    onClick={() => onGivePractice(approachingStudents.map((student) => student.id))}
                  >
                    {t('responses.verbs.practice')}
                  </button>
                </div>
              )}
              {onCopyStandardPrompt && (
                <div className="unit-results-students-actions">
                  <button
                    type="button"
                    className="teacher-ae-btn"
                    onClick={() => onCopyStandardPrompt('approaching', approachingStudents.length)}
                    title={t('standardPrompt.buttonHint')}
                  >
                    {t('standardPrompt.button')}
                  </button>
                </div>
              )}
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
              {!readOnly && onAssess && (
                <div className="unit-results-students-actions">
                  <button
                    type="button"
                    className={assessed === 0 || summary?.assessOthersFirst ? 'teacher-ae-btn-primary' : 'teacher-ae-btn'}
                    disabled={busy}
                    onClick={() => onAssess(noEvidenceStudents.map((student) => student.id))}
                  >
                    {t('responses.verbs.assess')}
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {why && !stage && !summary?.assessOthersFirst && (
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

      {showActions && (
        <div className="unit-results-card-actions">
          {canClose && (
            <button
              type="button"
              className="teacher-ae-btn-primary unit-results-card-primary"
              onClick={() => onCloseCycle?.(cycle)}
              disabled={busy}
            >
              {t('unitResults.cycle.close')}
            </button>
          )}
          {!readOnly && hasMore && (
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

    </article>
  );
};

export default StandardDecisionCard;
