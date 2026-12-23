import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import useDraftText from '../utils/useDraftText';
import OptionalPanel from './OptionalPanel';

const MAX_LENGTH = 1200;

const TeacherRemarkSection = ({ value, onSave, locked }) => {
  const { t } = useTranslation(['reportGenerator']);
  const [text, setText] = useDraftText(value);

  return (
    <OptionalPanel title={t('remarkTitle')} hint={locked ? t('remarkLockedHint') : t('optional')} filled={value}>
      <div className="rg-field">
        <label className="rg-label" htmlFor="teacherRemark">
          {t('remarkLabel')}
        </label>
        <textarea
          id="teacherRemark"
          name="teacherRemark"
          className="rg-textarea"
          value={text}
          onChange={(event) => setText(event.target.value)}
          onBlur={() => onSave(text)}
          maxLength={MAX_LENGTH}
          disabled={locked}
          placeholder={t('remarkPlaceholder')}
          dir="auto"
          rows={4}
        />
        <div className="rg-field-foot">
          <span>
            {locked ? t('remarkLockedFoot') : t('remarkFoot')}
          </span>
          <span>{t('remarkCount', { length: text.length, max: MAX_LENGTH })}</span>
        </div>
      </div>
    </OptionalPanel>
  );
};

export default memo(TeacherRemarkSection);
