import SideDrawer from './SideDrawer';
import {
  decisionPresentation,
  isLowerPrecision,
  levelPresentation,
  reportedBadges,
  reportedLevelPresentation,
  sourceTypeLabelKey
} from '../utils/unitResultsPresentation';

const HistorySection = ({ history, loading, error, t }) => (
  <section className="ae-drawer-section" data-testid="ae-history">
    <h3>{t('unitResults.drawer.history')}</h3>
    {loading && <p className="ae-drawer-muted">{t('unitResults.drawer.historyLoading')}</p>}
    {!loading && error && <p className="ae-drawer-error" role="alert">{t('unitResults.drawer.historyFailed')}</p>}
    {!loading && !error && history.length === 0 && (
      <p className="ae-drawer-muted">{t('unitResults.drawer.historyEmpty')}</p>
    )}
    {!loading && !error && history.length > 0 && (
      <ul className="ae-history-list">
        {history.map((entry) => (
          <li key={entry.id} className="ae-history-entry">
            <div className="ae-history-head">
              <span className="ae-history-date">{String(entry.date || '').slice(0, 10)}</span>
              <span className="ae-history-kind">{t(sourceTypeLabelKey(entry.sourceType))}</span>
              {entry.percent !== null && entry.percent !== undefined && Number.isFinite(Number(entry.percent)) && (
                <span className="ae-history-percent">{Math.round(Number(entry.percent))}%</span>
              )}
            </div>
            <div className="ae-history-source">{entry.sourceTitle || t('unitResults.drawer.noSource')}</div>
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
                    {question.chosenOption
                      ? ` · ${t('unitResults.drawer.chose')} ${question.chosenOption}`
                      : ''}
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
    )}
  </section>
);

const CellDrawer = ({
  target,
  mode,
  levelCount,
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
  onClose
}) => {
  if (!target) return null;

  const { student, standard, cell, summary } = target;
  const level = cell?.level || 'no_evidence';
  const presentation = levelPresentation(level);
  const reported = cell?.reported || null;
  const reportedPresentation = reportedLevelPresentation(reported?.level, levelCount);
  const badges = reportedBadges(reported || {});
  const decision = decisionPresentation(summary?.decision);
  const assessed = (Number(summary?.met) || 0) + (Number(summary?.notYet) || 0);
  const latestDate = cell?.latest?.date ? String(cell.latest.date).slice(0, 10) : '';
  const canAct = canDecide && assessed > 0 && !busy && !savedChoice;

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
      </div>

      <dl className="ae-drawer-facts">
        <div>
          <dt>{t('unitResults.drawer.evidencePoints')}</dt>
          <dd>{cell?.evidenceCount ?? 0}</dd>
        </div>
        <div>
          <dt>{t('unitResults.drawer.occasions')}</dt>
          <dd>{cell?.occasions ?? 0}</dd>
        </div>
        <div>
          <dt>{t('unitResults.drawer.scoredPoints')}</dt>
          <dd>{cell?.scoredPoints ?? 0}</dd>
        </div>
      </dl>

      <section className="ae-drawer-section">
        <h3>{t('unitResults.drawer.latest')}</h3>
        {cell?.latest ? (
          <ul className="ae-drawer-evidence">
            <li>
              <span>{t('unitResults.drawer.source')}</span>
              <strong>{cell.latest.sourceTitle || t('unitResults.drawer.noSource')}</strong>
            </li>
            {Number.isFinite(Number(cell.latest.percent)) && (
              <li>
                <span>{t('unitResults.drawer.percent')}</span>
                <strong>{Math.round(Number(cell.latest.percent))}%</strong>
              </li>
            )}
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

      <HistorySection history={history} loading={historyLoading} error={historyError} t={t} />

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
              disabled={!canAct}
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
