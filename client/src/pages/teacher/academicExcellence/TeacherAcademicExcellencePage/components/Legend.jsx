import {
  levelBands,
  meetsAnchor,
  statusPresentation,
  TEACHING_STATUS_ORDER,
  TEACHING_STATUS_PRESENTATION
} from '../utils/unitResultsPresentation';
import { FEWEST_ANSWERS } from '../utils/skillpathPractice';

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

// The new scoring's four statuses with their own cut-offs, plus the two
// cells that carry no status: an early read and a blank.
const TeachingLegend = ({ t, teachingStatus }) => {
  const bands = teachingStatus?.bands || {};
  const values = {
    notYet: bands.notYetPercent ?? 50,
    notYetTop: Math.max(0, (bands.meetsPercent ?? 75) - 1),
    meets: bands.meetsPercent ?? 75,
    meetsTop: Math.max(0, (bands.exceedsPercent ?? 90) - 1),
    exceeds: bands.exceedsPercent ?? 90,
    weeks: teachingStatus?.staleWeeks ?? 4,
    count: teachingStatus?.minQuestions ?? 10
  };
  const bandKeys = {
    not_yet: 'unitResults.teaching.bands.notYet',
    approaching: 'unitResults.teaching.bands.approaching',
    meets: 'unitResults.teaching.bands.meets',
    exceeds: 'unitResults.teaching.bands.exceeds'
  };
  return (
    <div className="ae-legend">
      {TEACHING_STATUS_ORDER.map((status) => {
        const presentation = TEACHING_STATUS_PRESENTATION[status];
        return (
          <span
            key={status}
            className={`ae-legend-item tone-${presentation.tone}`}
            title={t(bandKeys[status], values)}
          >
            <span className="ae-legend-dot" aria-hidden="true" />
            {t(presentation.labelKey)}
            <span className="ae-legend-band">{t(bandKeys[status], values)}</span>
          </span>
        );
      })}
      <span className="ae-legend-item tone-early" title={t('unitResults.teaching.earlyReadHint', values)}>
        <span className="ae-legend-dot" aria-hidden="true">~</span>
        {t('unitResults.teaching.earlyRead')}
      </span>
      <span className="ae-legend-item is-not_started" title={t('unitResults.teaching.notCountedHint')}>
        <span className="ae-legend-dot" aria-hidden="true">–</span>
        {t('unitResults.teaching.notCounted')}
      </span>
      <span className="ae-legend-item is-stale-sample" title={t('unitResults.teaching.staleHint', values)}>
        <span className="ae-legend-dot" aria-hidden="true" />
        {t('unitResults.teaching.stale')}
      </span>
    </div>
  );
};

// What a practice cell can hold. It has no levels, so no colours to explain.
const PracticeLegend = ({ t }) => (
  <div className="ae-legend">
    <span className="ae-legend-item"><b><bdi dir="ltr">75% · 8</bdi></b> {t('unitResults.practice.legendPercent')}</span>
    <span className="ae-legend-item"><b>{t('unitResults.practice.done', { count: 3 })}</b> {t('unitResults.practice.legendFew', { count: FEWEST_ANSWERS })}</span>
    <span className="ae-legend-item"><span className="ae-need" aria-hidden="true">!</span> {t('unitResults.practice.legendNeed')}</span>
  </div>
);

const Legend = ({ t, mode, policy, teachingStatus = null }) => {
  const bands = levelBands(policy);
  const bandValues = { developing: bands.developing, meets: bands.meets };
  if (mode === 'practice') return <PracticeLegend t={t} />;
  if (mode !== 'reported' && teachingStatus?.enabled === true) {
    return <TeachingLegend t={t} teachingStatus={teachingStatus} />;
  }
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
