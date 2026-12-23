import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import useDraftText from '../utils/useDraftText';
import OptionalPanel from './OptionalPanel';

const CustomPromptSection = ({ value, onChange }) => {
  const { t } = useTranslation(['reportGenerator']);
  const [text, setText] = useDraftText(value);

  return (
    <OptionalPanel title={t('customPromptTitle')} hint={t('optional')} filled={value}>
      <div className="rg-field">
        <label className="rg-label" htmlFor="customPrompt">
          {t('customPromptLabel')}
        </label>
        <textarea
          id="customPrompt"
          name="customPrompt"
          className="rg-textarea"
          value={text}
          onChange={(event) => setText(event.target.value)}
          onBlur={(event) => { if (text !== value) onChange(event); }}
          placeholder={t('customPromptPlaceholder')}
          dir="auto"
          rows={4}
        />
      </div>
    </OptionalPanel>
  );
};

export default memo(CustomPromptSection);
