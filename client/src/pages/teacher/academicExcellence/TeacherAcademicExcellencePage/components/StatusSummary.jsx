import InfoTip from './InfoTip';
import ReportBasis from './ReportBasis';
import ScoreBar from './ScoreBar';
import { exactPercent } from '../utils/unitResultsPresentation';

const REPORTED_SYMBOLS = {
  none: '–',
  beginning: '✗',
  developing: '◐',
  meets: '✓',
  exceeds: '★'
};

/**
 * The first thing under the header: where the student stands now (latest work
 * of any kind) beside the report card level (only work that counts), and the
 * latest score against the pass mark. Every status is an icon plus a word.
 */
const StatusSummary = ({
  t,
  presentation,
  reportedPresentation,
  reportedExact = '',
  reportBadges = [],
  percent = null,
  passMark,
  metaLine = '',
  lowerPrecision = false,
  reported = null,
  language = 'en'
}) => {
  const scoreLabel = percent === null
    ? ''
    : t('unitResults.drawer.scoreBarLabel', { percent: exactPercent(percent), pass: passMark });
  return (
    <section className="ae-summary" aria-label={t('unitResults.drawer.summaryLabel')}>
      <div className="ae-summary-chips">
        <div className={`ae-level-chip is-${presentation.className}`}>
          <span className="ae-level-chip-label">
            {t('unitResults.drawer.currentStatusLabel')}
            <InfoTip
              align="start"
              text={t('unitResults.drawer.currentStatusTip')}
              label={t('unitResults.drawer.infoLabel', { name: t('unitResults.drawer.currentStatusLabel') })}
            />
          </span>
          <span className="ae-level-chip-value">
            <span aria-hidden="true">{presentation.symbol}</span>
            {t(presentation.labelKey)}
          </span>
        </div>
        <div className={`ae-level-chip tone-${reportedPresentation.tone}`}>
          <span className="ae-level-chip-label">
            {t('unitResults.drawer.reportCardLevelLabel')}
            <InfoTip
              text={t('unitResults.drawer.reportCardTip')}
              label={t('unitResults.drawer.infoLabel', { name: t('unitResults.drawer.reportCardLevelLabel') })}
            />
          </span>
          <span className="ae-level-chip-value">
            <span aria-hidden="true">{REPORTED_SYMBOLS[reportedPresentation.tone] || '–'}</span>
            {t(reportedPresentation.labelKey)}
            {reportedExact && <bdi dir="ltr">{reportedExact}</bdi>}
          </span>
          {reportBadges.map((badge) => (
            <span key={badge.tone} className="ae-level-chip-badge">{t(badge.labelKey)}</span>
          ))}
          <ReportBasis reported={reported} t={t} language={language} />
        </div>
      </div>

      {percent !== null ? (
        <>
          <ScoreBar
            percent={percent}
            passMark={passMark}
            tone={presentation.className}
            label={scoreLabel}
            markLabel={t('unitResults.drawer.scoreMark', { percent: passMark })}
          />
          <p className="ae-summary-meta">{metaLine}</p>
        </>
      ) : (
        <p className="ae-summary-meta">{t('unitResults.drawer.noScoreYet')}</p>
      )}
      {lowerPrecision && <p className="ae-summary-meta">{t('unitResults.grid.lowerPrecision')}</p>}
    </section>
  );
};

export default StatusSummary;
