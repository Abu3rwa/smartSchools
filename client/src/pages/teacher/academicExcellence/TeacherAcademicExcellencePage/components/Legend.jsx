import { levelPresentation } from '../utils/unitResultsPresentation';

const LEGEND_LEVELS = ['met', 'not_yet', 'insufficient', 'no_evidence'];

const REPORTED_LEVELS = [
  { tone: 'none', labelKey: 'unitResults.reportedLevels.none' },
  { tone: 'beginning', labelKey: 'unitResults.reportedLevels.beginning' },
  { tone: 'developing', labelKey: 'unitResults.reportedLevels.developing' },
  { tone: 'meets', labelKey: 'unitResults.reportedLevels.meets' },
  { tone: 'exceeds', labelKey: 'unitResults.reportedLevels.exceeds' }
];

const REPORTED_MARKERS = [
  {
    tone: 'confirm',
    labelKey: 'unitResults.reported.shortConfirm',
    hintKey: 'unitResults.reported.legendConfirm'
  },
  {
    tone: 'provisional',
    labelKey: 'unitResults.reported.provisional',
    hintKey: 'unitResults.reported.legendProvisional'
  }
];

const Legend = ({ t, mode }) => (
  <div className="ae-legend">
    {mode === 'reported' ? (
      <>
        {REPORTED_LEVELS.map((item) => (
          <span key={item.tone} className={`ae-legend-item tone-${item.tone}`}>
            <span className="ae-legend-dot" aria-hidden="true" />
            {t(item.labelKey)}
          </span>
        ))}
        {REPORTED_MARKERS.map((item) => (
          <span
            key={item.tone}
            className="ae-legend-item ae-legend-marker"
            title={t(item.hintKey)}
          >
            <span className={`ae-legend-tag is-${item.tone}`} aria-hidden="true">{t(item.labelKey)}</span>
            <span className="ae-legend-marker-hint">{t(item.hintKey)}</span>
          </span>
        ))}
      </>
    ) : LEGEND_LEVELS.map((level) => {
      const presentation = levelPresentation(level);
      return (
        <span key={level} className={`ae-legend-item is-${presentation.className}`}>
          <span className="ae-legend-dot" aria-hidden="true">{presentation.symbol}</span>
          {t(presentation.labelKey)}
        </span>
      );
    })}
  </div>
);

export default Legend;
