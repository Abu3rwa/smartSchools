import { useTranslation } from 'react-i18next';

const CustomPromptSection = ({ value, onChange }) => {
  const { t } = useTranslation(['reportGenerator']);

  return (
    <div className="rg-panel">
      <div className="rg-panel-head">
        <h3>{t('customPromptTitle')}</h3>
        <span className="rg-hint">{t('optional')}</span>
      </div>
      <div className="rg-field">
        <label className="rg-label" htmlFor="customPrompt">
          {t('customPromptLabel')}
        </label>
        <textarea
          id="customPrompt"
          name="customPrompt"
          className="rg-textarea"
          value={value}
          onChange={onChange}
          placeholder={t('customPromptPlaceholder')}
          rows={4}
        />
      </div>
    </div>
  );
};

export default CustomPromptSection;
