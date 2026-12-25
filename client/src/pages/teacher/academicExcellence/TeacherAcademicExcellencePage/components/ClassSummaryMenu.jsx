import LevelBar from './LevelBar';
import ToolMenu from './ToolMenu';
import { isTooFew } from '../../../../../utils/classLevel';
import { meetsAnchor } from '../utils/unitResultsPresentation';

const Percent = ({ value }) => <bdi dir="ltr">{value}%</bdi>;

/** The class in one number, for the standards on screen. Its panel shows how the number is made. */
const ClassSummaryMenu = ({ t, mode, levelCount, summary }) => {
  const total = summary?.total || 0;
  const view = `unitResults.overview.${mode === 'reported' ? 'reported' : 'current'}`;
  const thereKey = mode === 'reported' && levelCount <= meetsAnchor(levelCount) ? 'thereMeets' : 'there';
  return (
    <ToolMenu
      hover
      label={(
        <>
          {t('unitResults.overview.title')}
          <strong className="ae-summary-percent">{total > 0 ? <Percent value={summary.percent} /> : '–'}</strong>
        </>
      )}
      panelLabel={t('unitResults.overview.title')}
      panelClass="ae-summary-panel"
      disabled={!summary}
    >
      {total === 0 ? <p>{t(`${view}.none`)}</p> : (
        <>
          <div className="ae-summary-head">
            <strong><Percent value={summary.percent} /></strong>
            <p>
              <b>{t(`${view}.${thereKey}`)}</b>
              <span>
                {t(`${view}.count`, { there: summary.there, count: total })} · {t('unitResults.overview.standards', { count: summary.standardCount })}
              </span>
            </p>
          </div>
          {isTooFew(total) && <p>{t('unitResults.overview.few')}</p>}
          <LevelBar parts={summary.parts} total={total} label={summary.parts.map((part) => `${t(part.labelKey)} ${part.count}`).join(', ')} />
          <ul className="ae-summary-counts">
            {summary.parts.map((part) => (
              <li key={part.labelKey}>
                <span className={`ae-overview-dot tone-${part.tone}`} aria-hidden="true" />
                <span>{t(part.labelKey)}</span>
                <b>{part.count}</b>
              </li>
            ))}
          </ul>
        </>
      )}
    </ToolMenu>
  );
};

export default ClassSummaryMenu;
