import { useState } from 'react';
import SideDrawer from './SideDrawer';
import TeacherCheckControl from './TeacherCheckControl';
import {
  decisionPresentation,
  isAlmostThere,
  isLowerPrecision,
  levelBands,
  levelStatusGap,
  passMarkFor,
  reportedBadges,
  reportedLevelPresentation,
  sourceTypeLabelKey,
  statusPresentation,
  studentNextStepKey
} from '../utils/unitResultsPresentation';
import { teachingLevelOf } from '../utils/gridView';
import './CellDrawerEvidence.css';

const dayOf = (value) => (value ? String(value).slice(0, 10) : '');

const TEACHING_STATUS_KEYS = {
  not_yet: 'notYet',
  approaching: 'approaching',
  meets: 'meets',
  exceeds: 'exceeds'
};

const scoreText = (value) => (Number.isFinite(Number(value)) ? Number(value).toFixed(2) : '');

// New scoring only: every source behind this student's score, newest first,
// with right/total, whether the score used it and why not.
const TeachingEvidenceSection = ({ view, evidence, t }) => {
  const statusKey = TEACHING_STATUS_KEYS[view?.status || view?.leaning];
  const statusLabel = statusKey ? t(`unitResults.teaching.status.${statusKey}`) : '';
  let summaryLine = t('unitResults.teaching.notCountedHint');
  if (view?.state === 'scored') {
    summaryLine = t('unitResults.evidenceList.scored', {
      status: statusLabel,
      score: scoreText(view.scale4),
      percent: Math.round(Number(view.percent) || 0),
      used: view.sourcesUsed,
      questions: view.questionsUsed
    });
  } else if (view?.state === 'early_read') {
    summaryLine = t('unitResults.evidenceList.earlyRead', {
      status: statusLabel,
      score: scoreText(view.scale4),
      percent: Math.round(Number(view.percent) || 0),
      needed: view.questionsNeeded
    });
  }
  const list = Array.isArray(evidence) ? evidence : [];
  return (
    <section className="ae-drawer-section ae-evidence-list" aria-label={t('unitResults.evidenceList.title')}>
      <h3>{t('unitResults.evidenceList.title')}</h3>
      <p className="ae-drawer-explain">{summaryLine}</p>
      {list.length === 0 ? (
        <p className="ae-drawer-muted">{t('unitResults.evidenceList.empty')}</p>
      ) : (
        <ul className="ae-evidence-items">
          {list.map((item, index) => (
            <li
              key={`${item.sourceType}:${item.sourceTitle}:${item.date}:${index}`}
              className={item.counted ? 'is-counted' : 'is-not-counted'}
            >
              <div className="ae-evidence-line">
                <strong dir="auto">{item.sourceTitle || t(sourceTypeLabelKey(item.sourceType))}</strong>
                <span className="ae-evidence-type">{t(sourceTypeLabelKey(item.sourceType))}</span>
              </div>
              <div className="ae-evidence-line">
                <span>{dayOf(item.date) || t('unitResults.evidenceList.noDate')}</span>
                <span>
                  {item.possible > 0
                    ? t('unitResults.evidenceList.rightOf', {
                      correct: item.correct,
                      total: item.possible,
                      percent: Math.round(Number(item.percent) || 0)
                    })
                    : t('unitResults.evidenceList.noPoints')}
                </span>
              </div>
              <div className="ae-evidence-line">
                <span className={item.counted ? 'ae-evidence-used' : 'ae-evidence-skipped'}>
                  {item.counted
                    ? t('unitResults.evidenceList.counted')
                    : t(`unitResults.evidenceList.reason.${item.reason || 'beyond_sources'}`)}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};

const HistorySection = ({
  history,
  loading,
  error,
  t,
  canManage = false,
  onSetAside,
  onUndoSetAside,
  busyId = ''
}) => {
  const [reasonFor, setReasonFor] = useState('');
  const [reason, setReason] = useState('');

  const startReason = (entryId) => {
    setReasonFor(entryId);
    setReason('');
  };

  const submit = async (entry) => {
    const trimmed = reason.trim();
    if (trimmed.length < 3 || !onSetAside) return;
    try {
      await onSetAside(entry, trimmed);
      setReasonFor('');
      setReason('');
    } catch {
      // The parent reports the failure; the typed reason stays on screen.
    }
  };

  return (
    <section className="ae-drawer-section" data-testid="ae-history">
      <h3>{t('unitResults.drawer.history')}</h3>
      {loading && <p className="ae-drawer-muted">{t('unitResults.drawer.historyLoading')}</p>}
      {!loading && error && <p className="ae-drawer-error" role="alert">{t('unitResults.drawer.historyFailed')}</p>}
      {!loading && !error && history.length === 0 && (
        <p className="ae-drawer-muted">{t('unitResults.drawer.historyEmpty')}</p>
      )}
      {!loading && !error && history.length > 0 && (
        <ul className="ae-history-list">
          {history.map((entry) => {
            const setAside = entry.setAside || null;
            return (
              <li
                key={entry.id}
                className={`ae-history-entry${setAside ? ' is-set-aside' : ''}`}
              >
                <div className="ae-history-head">
                  <span className="ae-history-date">{dayOf(entry.date)}</span>
                  <span className="ae-history-kind">{t(sourceTypeLabelKey(entry.sourceType))}</span>
                  {!setAside && entry.percent !== null && entry.percent !== undefined && Number.isFinite(Number(entry.percent)) && (
                    <span className="ae-history-percent">{Math.round(Number(entry.percent))}%</span>
                  )}
                </div>
                <div className="ae-history-source">{entry.sourceTitle || t('unitResults.drawer.noSource')}</div>
                {setAside ? (
                  <>
                    <span className="ae-set-aside-badge">{t('responses.setAside.badge')}</span>
                    <p className="ae-set-aside-reason">{setAside.reason}</p>
                    <p className="ae-set-aside-meta">
                      {t('responses.setAside.by', {
                        name: setAside.byName || '—',
                        date: dayOf(setAside.at)
                      })}
                    </p>
                    {canManage && onUndoSetAside && (
                      <button
                        type="button"
                        className="ae-set-aside-link"
                        disabled={busyId === entry.id}
                        onClick={() => onUndoSetAside(setAside.id)}
                      >
                        {t('responses.setAside.undo')}
                      </button>
                    )}
                  </>
                ) : (
                  <>
                    <div className="ae-history-flags">
                      <span className={`ae-history-flag ${entry.countsYear ? 'is-year' : 'is-teaching'}`}>
                        {entry.countsYear
                          ? t('unitResults.drawer.countsYear')
                          : t('unitResults.drawer.countsTeaching')}
                      </span>
                      {entry.fromSupport && (
                        <span className="ae-history-flag is-support">{t('unitResults.drawer.fromSupport')}</span>
                      )}
                    </div>
                    {Array.isArray(entry.missedQuestions) && entry.missedQuestions.length > 0 && (
                      <ul className="ae-history-missed">
                        {entry.missedQuestions.map((question, index) => (
                          <li key={`${question.questionKey}-${index}`}>
                            <span className="ae-history-missed-label">{t('unitResults.drawer.missed')}</span>
                            {question.questionText || question.questionKey}
                            {(question.chosenAnswer || question.chosenOption) && (
                              <span className="ae-history-answer">
                                {t('unitResults.drawer.chose')}: {question.chosenAnswer || question.chosenOption}
                              </span>
                            )}
                            {question.correctAnswer && (
                              <span className="ae-history-answer">
                                {t('unitResults.drawer.correctAnswer')}: {question.correctAnswer}
                              </span>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                    {canManage && onSetAside && entry.sourceId && (
                      reasonFor === entry.id ? (
                        <div className="ae-set-aside-form">
                          <label className="ae-set-aside-label">
                            <span>{t('responses.setAside.reasonLabel')}</span>
                            <textarea
                              rows={2}
                              maxLength={500}
                              value={reason}
                              onChange={(event) => setReason(event.target.value)}
                              placeholder={t('responses.setAside.reasonPlaceholder')}
                            />
                          </label>
                          <div className="ae-set-aside-actions">
                            <button
                              type="button"
                              className="teacher-ae-btn"
                              disabled={reason.trim().length < 3 || busyId === entry.id}
                              onClick={() => submit(entry)}
                            >
                              {busyId === entry.id
                                ? t('responses.setAside.saving')
                                : t('responses.setAside.confirm')}
                            </button>
                            <button
                              type="button"
                              className="teacher-ae-btn"
                              disabled={busyId === entry.id}
                              onClick={() => { setReasonFor(''); setReason(''); }}
                            >
                              {t('responses.setAside.cancel')}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          className="ae-set-aside-link"
                          onClick={() => startReason(entry.id)}
                          title={t('responses.setAside.hint')}
                        >
                          {t('responses.setAside.action')}
                        </button>
                      )
                    )}
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
};

const CellDrawer = ({
  target,
  mode,
  levelCount,
  policy,
  t,
  canDecide,
  canOverride,
  busy,
  savedChoice,
  history = [],
  historyLoading = false,
  historyError = '',
  onRecord,
  onSupportPack,
  onCopyPrompt,
  onOverride,
  onSetAside,
  onUndoSetAside,
  onTeacherCheck,
  canManageEvidence = false,
  evidenceBusyId = '',
  teacherCheckBusy = false,
  onClose
}) => {
  if (!target) return null;

  const { student, standard, cell, summary } = target;
  const teachingView = cell?.teachingStatus?.view || null;
  const level = teachingLevelOf(cell) || cell?.level || 'no_evidence';
  const almost = isAlmostThere(cell, levelBands(policy).developing);
  const presentation = statusPresentation(level, { almost });
  const gap = levelStatusGap(cell, levelCount);
  const sourceName = (title, sourceType) => title || (sourceType ? t(sourceTypeLabelKey(sourceType)) : t('unitResults.drawer.noSource'));
  const correctCount = Number(cell?.latest?.correctCount);
  const questionCount = Number(cell?.latest?.questionCount);
  const hasTally = Number.isFinite(correctCount) && Number.isFinite(questionCount) && questionCount > 0;
  const reported = cell?.reported || null;
  const reportedPresentation = reportedLevelPresentation(reported?.level, levelCount);
  const badges = reportedBadges(reported || {});
  const decision = decisionPresentation(summary?.decision);
  const assessed = (Number(summary?.met) || 0) + (Number(summary?.notYet) || 0)
    + (Number(summary?.approaching) || 0);
  const latestDate = cell?.latest?.date ? String(cell.latest.date).slice(0, 10) : '';
  const canAct = canDecide && assessed > 0 && !busy && !savedChoice;

  // The latest teacher check comes back through the same history the drawer
  // already loaded; a 0–4 score is stored as score × 25 percent.
  const latestTeacherCheck = (Array.isArray(history) ? history : [])
    .find((entry) => entry.sourceType === 'teacher_check' && !entry.setAside) || null;
  const teacherCheckScore = latestTeacherCheck && Number.isFinite(Number(latestTeacherCheck.percent))
    ? Math.round(Number(latestTeacherCheck.percent) / 25)
    : null;
  const teacherCheckCountsYear = latestTeacherCheck?.countsYear === true;

  return (
    <SideDrawer
      open={Boolean(target)}
      title={t('unitResults.drawer.title')}
      closeLabel={t('unitResults.drawer.close')}
      onClose={onClose}
      testId="ae-cell-drawer"
    >
      <div className="ae-drawer-subject">
        <strong>{student.name || student.id}</strong>
        <span>{[standard.code, standard.name].filter(Boolean).join(' — ')}</span>
      </div>

      <div className={`ae-status-pill is-${presentation.className}`}>
        <span className="ae-cell-symbol" aria-hidden="true">{presentation.symbol}</span>
        {t(presentation.labelKey)}
        {teachingView?.state === 'scored' && Number.isFinite(Number(teachingView.scale4)) && (
          <span className="ae-status-score">
            {' '}
            {t('unitResults.evidenceList.scoreOf', { score: scoreText(teachingView.scale4) })}
          </span>
        )}
      </div>

      {teachingView && (
        <TeachingEvidenceSection view={teachingView} evidence={cell?.teachingStatus?.evidence} t={t} />
      )}

      <dl className="ae-drawer-facts">
        <div>
          <dt>
            {t('unitResults.drawer.evidencePoints')}
            <small className="ae-drawer-hint">{t('unitResults.drawer.evidencePointsHint')}</small>
          </dt>
          <dd>{cell?.evidenceCount ?? 0}</dd>
        </div>
        <div>
          <dt>
            {t('unitResults.drawer.occasions')}
            <small className="ae-drawer-hint">{t('unitResults.drawer.occasionsHint')}</small>
          </dt>
          <dd>{cell?.occasions ?? 0}</dd>
        </div>
        <div>
          <dt>
            {t('unitResults.drawer.scoredPoints')}
            <small className="ae-drawer-hint">{t('unitResults.drawer.scoredPointsHint')}</small>
          </dt>
          <dd>{cell?.scoredPoints ?? 0}</dd>
        </div>
      </dl>

      {gap && (
        <p className="ae-drawer-explain" role="note">
          {t(gap.key, {
            ...gap.values,
            latestSource: sourceName(gap.values.latestSource, cell?.latest?.sourceType),
            reportSource: sourceName(gap.values.reportSource, null)
          })}
        </p>
      )}

      <section className="ae-drawer-section">
        <h3>{t('unitResults.drawer.latest')}</h3>
        {cell?.latest ? (
          <ul className="ae-drawer-evidence">
            <li>
              <span>{t('unitResults.drawer.source')}</span>
              <strong>{sourceName(cell.latest.sourceTitle, cell.latest.sourceType)}</strong>
            </li>
            {Number.isFinite(Number(cell.latest.percent)) && (
              <li>
                <span>{t('unitResults.drawer.percent')}</span>
                <strong>
                  {hasTally
                    ? t('unitResults.drawer.correctOf', {
                      correct: correctCount,
                      total: questionCount,
                      percent: Math.round(Number(cell.latest.percent))
                    })
                    : `${Math.round(Number(cell.latest.percent))}%`}
                </strong>
              </li>
            )}
            <li>
              <span>{t('unitResults.drawer.passMark')}</span>
              <strong>{t('unitResults.drawer.passMarkValue', { percent: passMarkFor(standard) })}</strong>
            </li>
            {latestDate && (
              <li>
                <span>{t('unitResults.drawer.date')}</span>
                <strong>{latestDate}</strong>
              </li>
            )}
            {isLowerPrecision(cell.latest.precision) && (
              <li className="ae-drawer-note">{t('unitResults.grid.lowerPrecision')}</li>
            )}
          </ul>
        ) : (
          <p className="ae-drawer-muted">{t('unitResults.levels.noEvidence')}</p>
        )}
      </section>

      {onTeacherCheck && historyLoading && (
        <p className="ae-drawer-muted">{t('unitResults.drawer.historyLoading')}</p>
      )}
      {onTeacherCheck && !historyLoading && (
        <TeacherCheckControl
          key={`${student.id}:${standard.id}`}
          currentScore={teacherCheckScore}
          initialCountsYear={teacherCheckCountsYear}
          busy={teacherCheckBusy}
          t={t}
          onSave={onTeacherCheck}
        />
      )}

      <HistorySection
        history={history}
        loading={historyLoading}
        error={historyError}
        t={t}
        canManage={canManageEvidence}
        onSetAside={onSetAside}
        onUndoSetAside={onUndoSetAside}
        busyId={evidenceBusyId}
      />

      <section className="ae-drawer-section">
        <h3>{t('unitResults.drawer.reported')}</h3>
        <p className="ae-drawer-reported">
          {t(reportedPresentation.labelKey)}
          {badges.map((badge) => (
            <span key={badge.tone} className="ae-drawer-badge">{t(badge.labelKey)}</span>
          ))}
        </p>
        {reported?.overrideReason && <p className="ae-drawer-muted">{reported.overrideReason}</p>}
      </section>

      <section className="ae-drawer-section">
        <h3>{t('unitResults.drawer.suggestedStudent')}</h3>
        <p className="ae-drawer-decision">{t(studentNextStepKey(cell, { almost }))}</p>
        <h3>{t('unitResults.drawer.suggested')}</h3>
        <p className={`ae-drawer-decision tone-${decision.tone}`}>{t(decision.labelKey)}</p>
      </section>

      {canDecide && (
        <div className="ae-drawer-actions">
          <button
            type="button"
            className="teacher-ae-btn"
            onClick={() => onRecord('move_on')}
            disabled={!canAct}
          >
            {t('unitResults.decisions.moveOn')}
          </button>
          <button
            type="button"
            className="teacher-ae-btn"
            onClick={() => onRecord('support')}
            disabled={!canAct || level !== 'not_yet'}
            title={level === 'not_yet' ? undefined : t('unitResults.drawer.supportOnlyNotYet')}
          >
            {t('unitResults.drawer.supportStudent')}
          </button>
          {onSupportPack && (
            <button
              type="button"
              className="teacher-ae-btn primary"
              onClick={() => onSupportPack(student.id)}
              disabled={!canAct || level !== 'not_yet'}
              title={level === 'not_yet' ? undefined : t('unitResults.drawer.supportOnlyNotYet')}
            >
              {t('supportPack.build')}
            </button>
          )}
          {onCopyPrompt && (
            <button
              type="button"
              className="teacher-ae-btn"
              onClick={() => onCopyPrompt(student.id)}
              disabled={!canAct || !(Number(summary?.notYet) > 0)}
            >
              {t('prompt.menuButton')}
            </button>
          )}
          {busy && <p className="ae-drawer-muted">{t('unitResults.drawer.saving')}</p>}
          {savedChoice && <p className="ae-drawer-saved">{t('unitResults.drawer.saved')}</p>}
        </div>
      )}

      {mode === 'reported' && onOverride && canOverride && !busy && (
        <div className="ae-drawer-actions">
          <button type="button" className="teacher-ae-btn" onClick={onOverride}>
            {t('unitResults.drawer.override')}
          </button>
        </div>
      )}
    </SideDrawer>
  );
};

export default CellDrawer;
