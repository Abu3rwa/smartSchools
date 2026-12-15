import { levelBands, meetsAnchor, statusPresentation } from '../utils/unitResultsPresentation';

const LEGEND_LEVELS = [
  { level: 'met' },
  { level: 'not_yet', almost: true },
  { level: 'not_yet' },
  { level: 'no_evidence' }
];

const REPORTED_MARKERS = [
  {
    tone: 'confirm',
    labelKey: 'unitResults.reported.shortConfirm',
    hintKey: 'unitResults.reported.legendConfirm'
  },
  {
    tone: 'practice',
    labelKey: 'unitResults.reported.shortPractice',
    hintKey: 'unitResults.reported.practiceOnly'
  }
];

// Each reported number with the score band it stands for, from the school's
// own cut-offs. Five-level scales split Developing into 2 and 3.
const reportedLegendItems = (bands) => {
  const anchor = meetsAnchor(bands.levelCount);
  const developingNumbers = anchor > 3 ? '2–3' : '2';
  const items = [
    { tone: 'none', number: '–', labelKey: 'unitResults.reportedLevels.none', bandKey: 'unitResults.bands.none' },
    { tone: 'beginning', number: '1', labelKey: 'unitResults.reportedLevels.beginning', bandKey: 'unitResults.bands.beginning' },
    { tone: 'developing', number: developingNumbers, labelKey: 'unitResults.reportedLevels.developing', bandKey: 'unitResults.bands.developing' },
    { tone: 'meets', number: String(anchor), labelKey: 'unitResults.reportedLevels.meets', bandKey: 'unitResults.bands.meets' }
  ];
  if (bands.hasExceeds) {
    items.push({ tone: 'exceeds', number: String(bands.levelCount), labelKey: 'unitResults.reportedLevels.exceeds', bandKey: 'unitResults.bands.exceeds' });
  }
  return items;
};

const Legend = ({ t, mode, policy }) => {
  const bands = levelBands(policy);
  const bandValues = { developing: bands.developing, developingTop: bands.developingTop, meets: bands.meets };
  return (
    <div className="ae-legend">
      {mode === 'reported' ? (
        <>
          {reportedLegendItems(bands).map((item) => (
            <span
              key={item.tone}
              className={`ae-legend-item tone-${item.tone}`}
              title={t(item.bandKey, bandValues)}
            >
              <span className="ae-legend-dot" aria-hidden="true">{item.number}</span>
              {t(item.labelKey)}
              <span className="ae-legend-band">{t(item.bandKey, bandValues)}</span>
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
      ) : LEGEND_LEVELS.map((item) => {
        const presentation = statusPresentation(item.level, { almost: item.almost });
        return (
          <span
            key={presentation.className}
            className={`ae-legend-item is-${presentation.className}`}
            title={t(`unitResults.legendHints.${presentation.className}`, bandValues)}
          >
            <span className="ae-legend-dot" aria-hidden="true">{presentation.symbol}</span>
            {t(presentation.labelKey)}
          </span>
        );
      })}
    </div>
  );
};

export default Legend;
