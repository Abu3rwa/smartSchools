import { HiOutlineInformationCircle } from 'react-icons/hi';
import Legend from './Legend';
import ToolMenu from './ToolMenu';
import { levelBands } from '../utils/unitResultsPresentation';
import { practiceNoteKey } from '../utils/skillpathPractice';

/** What the three views mean, which standards they show, and the colours. */
const LevelInfo = ({ t, mode, policy, teachingStatus }) => {
  const { developing, meets } = levelBands(policy);
  return (
    <ToolMenu
      hover
      label={<HiOutlineInformationCircle aria-hidden="true" />}
      ariaLabel={t('unitResults.mode.about')}
      buttonClass="is-icon"
      panelLabel={t('unitResults.mode.about')}
      panelClass="ae-info-panel"
    >
      <p><b>{t('unitResults.mode.currentShort')}</b> {t('unitResults.mode.currentExplain')}</p>
      <p><b>{t('unitResults.mode.reported')}</b> {t('unitResults.mode.reportedExplain')}</p>
      <p><b>{t('unitResults.mode.practice')}</b> {t('unitResults.mode.practiceExplain')}</p>
      {mode === 'reported' && <p>{t('unitResults.mode.bands', { developing, meets })} {t('unitResults.mode.exact')}</p>}
      <p>{t(practiceNoteKey(teachingStatus))}</p>
      <Legend t={t} mode={mode} policy={policy} teachingStatus={teachingStatus} />
    </ToolMenu>
  );
};

export default LevelInfo;
