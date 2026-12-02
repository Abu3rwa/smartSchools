import { levelPresentation } from '../utils/unitResultsPresentation';

const LEGEND_LEVELS = ['met', 'not_yet', 'insufficient', 'no_evidence'];

const REPORTED_LEVELS = [
  { tone: 'none', labelKey: 'unitResults.reportedLevels.none' },
  { tone: 'beginning', labelKey: 'unitResults.reportedLevels.beginning' },
  { tone: 'developing', labelKey: 'unitResults.reportedLevels.developing' },
  { tone: 'meets', labelKey: 'unitResults.reportedLevels.meets' },
  { tone: 'exceeds', labelKey: 'unitResults.reportedLevels.exceeds' }
];

const Legend = ({ t, mode }) => (
  <div className="ae-legend">
    {mode === 'reported'
      ? REPORTED_LEVELS.map((item) => (
        <span key={item.tone} className={`ae-legend-item tone-${item.tone}`}>
          <span className="ae-legend-dot" aria-hidden="true" />
          {t(item.labelKey)}
        </span>
      ))
      : LEGEND_LEVELS.map((level) => {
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
