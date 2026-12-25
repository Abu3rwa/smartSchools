import ToolMenu from './ToolMenu';
import { startHereChipParts } from '../utils/unitResultsPresentation';
import { shortCode } from '../../../../../utils/standardCodes';

/** What to do first. Each suggestion opens its standard in the Responses window. */
const StartHereMenu = ({ t, items, disabled, onOpenStandard }) => (
  <ToolMenu
    label={(
      <>
        {t('unitResults.startHere.title')}
        {items.length > 0 && <span className="ae-start-count">{items.length}</span>}
      </>
    )}
    buttonClass={items.length > 0 ? 'is-start' : 'is-quiet'}
    panelLabel={t('unitResults.startHere.title')}
    panelClass="ae-start-panel"
    disabled={disabled}
  >
    {(close) => (items.length === 0 ? <p>{t('unitResults.startHere.empty')}</p> : (
      <>
        <p className="ae-start-basis">{t('unitResults.startHere.basis')}</p>
        {items.map((item) => {
          const { standard } = item;
          const { notYet, assessed, decision } = startHereChipParts(item);
          return (
            <button key={standard.id} type="button" className="ae-start-item" onClick={() => { close(); onOpenStandard(standard.id); }}>
              <b className="ae-start-code"><bdi>{shortCode(standard.code || '')}</bdi></b>
              <span className="ae-start-name">
                <b dir="auto">{standard.name}</b>
                <span>{t('unitResults.startHere.line', { notYet, assessed })}</span>
              </span>
              <span className="ae-start-action">
                {t(`unitResults.responseTag.${decision}`, { defaultValue: t('unitResults.responseTag.none') })}
              </span>
            </button>
          );
        })}
      </>
    ))}
  </ToolMenu>
);

export default StartHereMenu;
