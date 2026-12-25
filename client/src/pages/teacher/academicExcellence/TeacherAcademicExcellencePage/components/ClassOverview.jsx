import LevelBar from './LevelBar';
import { isTooFew } from '../../../../../utils/classLevel';
import { meetsAnchor, startHereChipParts } from '../utils/unitResultsPresentation';
import { shortCode } from '../../../../../utils/standardCodes';

const ClassNumbers = ({ t, mode, levelCount, summary }) => {
  const { total, percent, standardCount, there, parts } = summary;
  const reported = mode === 'reported';
  const view = reported ? 'reported' : 'current';
  if (total === 0) return <p className="ae-overview-line">{t(`unitResults.overview.${view}.none`)}</p>;

  const countLine = [
    t(`unitResults.overview.${view}.count`, { there, count: total }),
    t('unitResults.overview.standards', { count: standardCount })
  ].join(' · ');
  const levelsText = parts.map((part) => `${t(part.labelKey)} ${part.count}`).join(', ');
  const hasExceeds = levelCount > meetsAnchor(levelCount);
  return (
    <>
      {isTooFew(total) ? (
        <p className="ae-overview-line">{t(`unitResults.overview.${view}.tooFew`, { count: total })}</p>
      ) : (
        <p className="ae-overview-line">
          <strong className="ae-overview-percent"><bdi dir="ltr">{percent}%</bdi></strong>
          <span>
            <b>{t(`unitResults.overview.${view}.${reported && !hasExceeds ? 'thereMeets' : 'there'}`)}</b>
            <small>{countLine}</small>
          </span>
        </p>
      )}
      <LevelBar parts={parts} total={total} label={levelsText} />
      <ul className="ae-overview-counts">
        {parts.map((part) => (
          <li key={part.labelKey}>
            <span className={`ae-overview-dot tone-${part.tone}`} aria-hidden="true" />
            {t(part.labelKey)} <b>{part.count}</b>
          </li>
        ))}
      </ul>
    </>
  );
};

const StartHereCard = ({ t, item, onOpen }) => {
  const { standard } = item;
  const { notYet, assessed, decision } = startHereChipParts(item);
  const action = t(`unitResults.responseTag.${decision}`, { defaultValue: t('unitResults.responseTag.none') });
  const line = t('unitResults.startHere.line', { notYet, assessed });
  return (
    <li>
      <button
        type="button"
        className="ae-start-card"
        onClick={() => onOpen(standard.id)}
        title={[standard.code, standard.name, line, t(`unitResults.startHere.action.${decision}`, { defaultValue: action })]
          .filter(Boolean).join(' · ')}
      >
        <span className="ae-start-card-title" dir="auto">
          {standard.code && <b>{shortCode(standard.code)}</b>} {standard.name}
        </span>
        <span className="ae-start-card-line">{line} · <b>{action}</b></span>
      </button>
    </li>
  );
};

/** Above the grid: how the class is doing in the view on screen, and what to do first. */
const ClassOverview = ({ t, mode, levelCount, summary, startHere, hint, onOpenStandard }) => (
  <div className="ae-overview">
    <section className="ae-overview-panel" aria-label={t('unitResults.overview.title')}>
      <h2>{t('unitResults.overview.title')}</h2>
      <ClassNumbers t={t} mode={mode} levelCount={levelCount} summary={summary} />
    </section>
    <section className="ae-overview-panel" aria-label={t('unitResults.startHere.title')}>
      <h2>
        {t('unitResults.startHere.title')}
        {startHere.length > 0 && <small>{hint}</small>}
      </h2>
      {startHere.length === 0
        ? <p className="ae-overview-line">{t('unitResults.startHere.empty')}</p>
        : (
          <ul className="ae-start-cards">
            {startHere.map((item) => (
              <StartHereCard key={item.standard.id} t={t} item={item} onOpen={onOpenStandard} />
            ))}
          </ul>
        )}
    </section>
  </div>
);

export default ClassOverview;
