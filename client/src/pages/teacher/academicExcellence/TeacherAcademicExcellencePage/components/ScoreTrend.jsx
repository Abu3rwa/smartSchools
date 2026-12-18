import { chartLayout } from '../utils/teachingDrawer';

const TICKS = [0, 2, 3, 4];
const BAND_TINTS = [
  { from: 0, to: 2, tone: 'not_yet' },
  { from: 2, to: 3, tone: 'approaching' },
  { from: 3, to: 4, tone: 'meets' }
];

const shortDate = (value, language) => {
  try {
    return new Intl.DateTimeFormat(language === 'ar' ? 'ar' : 'en-GB', {
      day: 'numeric',
      month: 'short',
      numberingSystem: 'latn'
    }).format(new Date(value));
  } catch {
    return '';
  }
};

const kindLabel = (kind, t) => {
  if (kind === 'early') return t('unitResults.teaching.earlyRead');
  if (kind === 'stale') return t('unitResults.teaching.stale');
  if (kind === 'counted') return t('unitResults.drawer.trendKey.counted');
  return t('unitResults.drawer.trendKey.notCounted');
};

const Point = ({ point, x, y, title }) => {
  if (point.kind === 'counted') {
    return <circle className="ae-td-pt is-counted" cx={x} cy={y} r="5"><title>{title}</title></circle>;
  }
  if (point.kind === 'stale') {
    return <circle className="ae-td-pt is-stale" cx={x} cy={y} r="4.5"><title>{title}</title></circle>;
  }
  if (point.kind === 'early') {
    return <circle className="ae-td-pt is-early" cx={x} cy={y} r="5"><title>{title}</title></circle>;
  }
  return <circle className="ae-td-pt is-skip" cx={x} cy={y} r="3.5"><title>{title}</title></circle>;
};

/**
 * Score over time: one point per assessment on the 0-4 scale with the band
 * tints behind, counted points joined, not-counted points hollow, and a
 * dashed line at the current score. Oldest at the reading start.
 */
const ScoreTrend = ({ t, language = 'en', points = [], currentScore = null, currentLabel = '', rtl = false }) => {
  if (!points.length) {
    return (
      <section className="ae-td-section" aria-label={t('unitResults.teaching.trend')} data-testid="ae-td-trend">
        <h3 className="ae-td-h3">{t('unitResults.teaching.trend')}</h3>
        <div className="ae-td-empty-trend">{t('unitResults.teaching.trendEmpty')}</div>
      </section>
    );
  }
  const layout = chartLayout({ count: points.length, rtl });
  const { width, height, left, plotW, xOf, yOf } = layout;
  const placed = points.map((point, index) => ({ ...point, x: xOf(index), y: yOf(point.score) }));
  const joined = placed.filter((point) => point.kind === 'counted' || point.kind === 'stale' || point.kind === 'early');
  const kinds = new Set(points.map((point) => point.kind));
  const hasCurrent = Number.isFinite(Number(currentScore));
  // Long histories keep every point but label only some dates.
  const labelEvery = Math.max(1, Math.ceil(points.length / 8));
  const fmt = (value) => Number(value).toFixed(2);

  return (
    <section className="ae-td-section" aria-label={t('unitResults.teaching.trend')} data-testid="ae-td-trend">
      <h3 className="ae-td-h3">{t('unitResults.teaching.trend')}</h3>
      <div className="ae-td-card ae-td-chartcard">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={t('unitResults.teaching.trend')}
          className="ae-td-chart"
        >
          {BAND_TINTS.map((band) => (
            <rect
              key={band.tone}
              className={`ae-td-band is-${band.tone}`}
              x={left}
              y={yOf(band.to)}
              width={plotW}
              height={yOf(band.from) - yOf(band.to)}
            />
          ))}
          {TICKS.map((value) => (
            <g key={value}>
              <line className="ae-td-grid" x1={left} x2={left + plotW} y1={yOf(value)} y2={yOf(value)} />
              <text className="ae-td-tick-label" x={layout.tickX} y={yOf(value) + 3.5} textAnchor={layout.tickAnchor}>
                {fmt(value)}
              </text>
            </g>
          ))}
          {joined.length > 1 && (
            <polyline
              className={`ae-td-line${kinds.has('counted') ? '' : ' is-dashed'}`}
              points={joined.map((point) => `${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(' ')}
            />
          )}
          {hasCurrent && (
            <line
              className="ae-td-current"
              x1={left}
              x2={left + plotW}
              y1={yOf(currentScore)}
              y2={yOf(currentScore)}
            />
          )}
          {placed.map((point) => (
            <Point
              key={point.key}
              point={point}
              x={point.x.toFixed(1)}
              y={point.y.toFixed(1)}
              title={`${shortDate(point.date, language)} · ${fmt(point.score)} · ${kindLabel(point.kind, t)}`}
            />
          ))}
          {placed.map((point, index) => {
            const isLast = index === placed.length - 1;
            if (!isLast && index % labelEvery !== 0) return null;
            const x = Math.max(left + 14, Math.min(left + plotW - 14, point.x));
            return (
              <text key={`d-${point.key}`} className="ae-td-date" x={x.toFixed(1)} y={layout.labelY} textAnchor="middle">
                {shortDate(point.date, language)}
              </text>
            );
          })}
        </svg>
        <ul className="ae-td-key">
          {kinds.has('counted') && (
            <li><span className="ae-td-kd is-counted" aria-hidden="true" />{t('unitResults.drawer.trendKey.counted')}</li>
          )}
          {kinds.has('not_counted') && (
            <li><span className="ae-td-kd is-skip" aria-hidden="true" />{t('unitResults.drawer.trendKey.notCounted')}</li>
          )}
          {kinds.has('stale') && (
            <li><span className="ae-td-kd is-stale" aria-hidden="true" />{t('unitResults.teaching.stale')}</li>
          )}
          {kinds.has('early') && (
            <li><span className="ae-td-kd is-early" aria-hidden="true" />{t('unitResults.teaching.earlyRead')}</li>
          )}
          {hasCurrent && (
            <li>
              <span className="ae-td-kd is-current" aria-hidden="true" />
              {t('unitResults.drawer.trendKey.current')} <span dir="ltr">{currentLabel || fmt(currentScore)}</span>
            </li>
          )}
        </ul>
      </div>
    </section>
  );
};

export default ScoreTrend;
