import { levelPresentation } from '../utils/unitResultsPresentation';

const LEGEND_LEVELS = ['met', 'not_yet', 'insufficient', 'no_evidence'];

const Legend = ({ t }) => (
  <div className="ae-legend">
    {LEGEND_LEVELS.map((level) => {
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
