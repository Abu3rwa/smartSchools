import { HiOutlineInformationCircle } from 'react-icons/hi';
import { levelBands } from '../utils/unitResultsPresentation';

const VIEWS = [
  ['current', 'unitResults.mode.currentShort'],
  ['reported', 'unitResults.mode.reported']
];

const HiddenNote = ({ t, texts, count, shown, onToggle }) => (
  <p className="ae-empty-note">
    <span>{t(`${texts}.${shown ? 'shown' : 'hidden'}`, { count })}</span>
    <button type="button" className="ae-text-btn" aria-expanded={shown} onClick={onToggle}>
      {t(`${texts}.${shown ? 'hide' : 'show'}`)}
    </button>
  </p>
);

/** The grid's own header: which level it shows, and which standards it leaves out. */
const ResultsHeader = ({ t, mode, onModeChange, policy, practiceOnly, empty }) => {
  const bands = levelBands(policy);
  const modeInfo = [
    t('unitResults.mode.currentExplain'),
    t('unitResults.mode.reportedExplain'),
    t('unitResults.mode.bands', {
      developing: bands.developing,
      developingTop: bands.developingTop,
      meets: bands.meets
    })
  ].join('\n');
  return (
    <div className="ae-results-head">
      <div className="ae-mode-group">
        <div className="ae-switch" role="group" aria-label={t('unitResults.mode.label')}>
          {VIEWS.map(([value, labelKey]) => (
            <button key={value} type="button" aria-pressed={mode === value} onClick={() => onModeChange(value)}>
              {t(labelKey)}
            </button>
          ))}
        </div>
        <span className="ae-mode-info" title={modeInfo} aria-label={modeInfo} role="img">
          <HiOutlineInformationCircle aria-hidden="true" />
        </span>
      </div>
      <div className="ae-results-notes">
        {practiceOnly.count > 0 && <HiddenNote t={t} texts="unitResults.practiceOnly" {...practiceOnly} />}
        {empty.count > 0 && <HiddenNote t={t} texts="unitResults.emptyStandards" {...empty} />}
      </div>
    </div>
  );
};

export default ResultsHeader;
