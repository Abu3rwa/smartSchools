import SideDrawer from './SideDrawer';
import {
  decisionPresentation,
  isLowerPrecision,
  levelPresentation,
  reportedBadges,
  reportedLevelPresentation
} from '../utils/unitResultsPresentation';

const CellDrawer = ({
  target,
  mode,
  levelCount,
  t,
  canDecide,
  canOverride,
  busy,
  savedChoice,
  onRecord,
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
