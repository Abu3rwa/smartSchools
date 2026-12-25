import InfoTip from './InfoTip';
import ReportBasis from './ReportBasis';
import { exactPercent, scoreAge, scoreSourcesNote } from '../utils/unitResultsPresentation';
import { STATE_SYMBOLS, TEACHING_STATUS_KEYS, bandSegments, numberRuns } from '../utils/teachingDrawer';

// Numbers stay left-to-right runs inside Arabic text.
const WithNumbers = ({ text }) => numberRuns(text).map((part, index) => (
  part.number
    ? <bdi key={`n${index}`} dir="ltr">{part.text}</bdi>
    : part.text
));

const scoreText = (value) => (Number.isFinite(Number(value)) ? Number(value).toFixed(2) : '');

// The four-band percent bar: tinted bands, the fill to the pooled percent,
// a marker, and the 2.00 / 3.00 / 4.00 cut-offs. Decorative: the same facts
// are in the text around it.
const BandBar = ({ percent, bands, early }) => {
  const segments = bandSegments(bands);
  const p = percent !== null && percent !== undefined && Number.isFinite(Number(percent))
    ? Math.max(0, Math.min(100, Number(percent)))
    : null;
  const cuts = [
    { value: '2.00', at: bands.notYetPercent },
    { value: '3.00', at: bands.meetsPercent },
    { value: '4.00', at: bands.exceedsPercent }
  ];
  return (
    <div className="ae-td-pbar" aria-hidden="true">
      <div className="ae-td-track">
        {segments.map((segment) => (
          <span key={segment.key} className={`ae-td-seg is-${segment.key}`} style={{ inlineSize: `${segment.width}%` }} />
        ))}
        {p !== null && <span className={`ae-td-fill${early ? ' is-early' : ''}`} style={{ inlineSize: `${p}%` }} />}
        {cuts.map((cut) => (
          <span key={cut.value} className="ae-td-tick" style={{ insetInlineStart: `${cut.at}%` }} />
        ))}
        {p !== null && <span className={`ae-td-mark${early ? ' is-early' : ''}`} style={{ insetInlineStart: `${p}%` }} />}
      </div>
      <div className="ae-td-ticks">
        {cuts.map((cut) => (
          <span key={cut.value} style={{ insetInlineStart: `${cut.at}%` }}><bdi dir="ltr">{cut.value}</bdi></span>
        ))}
      </div>
    </div>
  );
};

const BandLegend = ({ t, bands }) => {
  const values = {
    notYet: bands.notYetPercent,
    notYetTop: bands.meetsPercent - 1,
    meets: bands.meetsPercent,
    meetsTop: bands.exceedsPercent - 1,
    exceeds: bands.exceedsPercent
  };
  return (
    <ul className="ae-td-legend">
      {['not_yet', 'approaching', 'meets', 'exceeds'].map((key) => (
        <li key={key} className={`is-${key}`}>
          <i aria-hidden="true" />
          <b>{t(`unitResults.teaching.status.${TEACHING_STATUS_KEYS[key]}`)}</b>
          <span><WithNumbers text={t(`unitResults.teaching.bands.${TEACHING_STATUS_KEYS[key]}`, values)} /></span>
        </li>
      ))}
    </ul>
  );
};

/**
 * The hero card for the new scoring: the 0-4 score, the status pill, the
 * band bar and legend, sources and questions, the report card level, and a
 * note for old work, an early read or no evidence.
 */
const ScoreHero = ({
  t,
  view,
  state,
  bands,
  staleWeeks = 4,
  reportLabelKey,
  reportBadges = [],
  reported = null,
  language = 'en'
}) => {
  const early = state === 'early';
  const none = state === 'none';
  const stale = !none && view?.stale === true;
  const scale4 = scoreText(view?.scale4);
  let number = '–';
  if (!none && scale4) number = early ? `~${scale4}` : scale4;
  const percent = !none && view?.percent !== null && view?.percent !== undefined && Number.isFinite(Number(view.percent))
    ? Number(view.percent)
    : null;
  const age = scoreAge(view);
  const statusWord = (key) => (TEACHING_STATUS_KEYS[key] ? t(`unitResults.teaching.status.${TEACHING_STATUS_KEYS[key]}`) : '');

  let pillWord = t('unitResults.drawer.noEvidencePill');
  if (early) pillWord = t('unitResults.teaching.earlyRead');
  else if (!none) pillWord = statusWord(state);
  const leaning = early && TEACHING_STATUS_KEYS[view?.leaning]
    ? t('unitResults.teaching.leaning', { status: statusWord(view.leaning) })
    : '';

  const sourcesNote = scoreSourcesNote(view);
  const used = Number(view?.sourcesUsed) || 0;
  const questions = Number(view?.questionsUsed) || 0;
  const sourcesText = sourcesNote
    ? t(sourcesNote.key, { used: sourcesNote.used, requested: sourcesNote.requested })
    : t(used === 1 ? 'unitResults.drawer.sourcesOne' : 'unitResults.drawer.sourcesMany', { n: used });
  const questionsText = t(
    questions === 1 ? 'unitResults.drawer.stats.questionsOne' : 'unitResults.drawer.stats.questionsMany',
    { n: questions }
  );

  let note = null;
  if (none) {
    note = <p className="ae-td-note">{t('unitResults.drawer.historyEmpty')}</p>;
  } else if (early) {
    const needed = Number(view?.questionsNeeded) || 0;
    note = (
      <p className="ae-td-note is-warn">
        {[
          t('unitResults.teaching.questionsSoFar', { count: questions }),
          needed > 0 ? t('unitResults.teaching.questionsNeeded', { count: needed }) : ''
        ].filter(Boolean).join(' · ')}
      </p>
    );
  } else if (stale) {
    note = <p className="ae-td-note is-warn">{t('unitResults.teaching.staleHint', { weeks: staleWeeks })}</p>;
  }

  return (
    <section
      className={`ae-td-card ae-td-hero is-${state}${stale ? ' is-stale' : ''}`}
      aria-label={t('unitResults.drawer.summaryLabel')}
      data-testid="ae-td-hero"
    >
      <div className="ae-td-hero-top">
        <div className="ae-td-hero-score">
          <div className="ae-td-score-row">
            <span className="ae-td-num" dir="ltr">{number}</span>
            <span className="ae-td-of4">{t('unitResults.drawer.ofFour')}</span>
          </div>
          {!none && (
            <p className="ae-td-age-row">
              {percent !== null && (
                <span className="ae-td-pct">
                  <WithNumbers text={t('unitResults.drawer.percentOfPoints', { percent: exactPercent(percent) })} />
                </span>
              )}
              {age && <span className="ae-td-age"><WithNumbers text={t(age.key, { count: age.count })} /></span>}
              {stale && <span className="ae-td-chip-old">{t('unitResults.teaching.stale')}</span>}
            </p>
          )}
        </div>
        <div className="ae-td-statuswrap">
          <span className={`ae-td-pill is-${state}`}>
            <span className="ae-td-sym" aria-hidden="true">{STATE_SYMBOLS[state] || STATE_SYMBOLS.none}</span>
            {pillWord}
          </span>
          {leaning && <span className="ae-td-lean">{leaning}</span>}
        </div>
      </div>

      <BandBar percent={percent} bands={bands} early={early} />
      <BandLegend t={t} bands={bands} />

      <div className="ae-td-metaline">
        <span>
          <WithNumbers text={none ? questionsText : `${sourcesText} · ${questionsText}`} />
        </span>
        <span className="ae-td-report">
          {t('unitResults.drawer.reportCardLevelLabel')}:{' '}
          <b>{t(reportLabelKey)}</b>
          {reportBadges.map((badge) => (
            <span key={badge.tone} className="ae-td-report-badge">{t(badge.labelKey)}</span>
          ))}
          <InfoTip
            text={t('unitResults.drawer.reportCardTip')}
            label={t('unitResults.drawer.infoLabel', { name: t('unitResults.drawer.reportCardLevelLabel') })}
          />
        </span>
      </div>
      <ReportBasis reported={reported} t={t} language={language} />
      {note}
    </section>
  );
};

export default ScoreHero;
