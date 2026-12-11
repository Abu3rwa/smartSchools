import { useTranslation } from 'react-i18next';

const MAX_LENGTH = 1200;

const TeacherRemarkSection = ({ value, onChange, onBlur, locked }) => {
  const { t } = useTranslation(['reportGenerator']);
  const length = (value || '').length;

  return (
    <div className="rg-panel">
      <div className="rg-panel-head">
        <h3>{t('remarkTitle')}</h3>
        <span className="rg-hint">{locked ? t('remarkLockedHint') : t('optional')}</span>
      </div>
      <div className="rg-field">
        <label className="rg-label" htmlFor="teacherRemark">
          {t('remarkLabel')}
        </label>
        <textarea
          id="teacherRemark"
          name="teacherRemark"
          className="rg-textarea"
          value={value || ''}
          onChange={onChange}
          onBlur={onBlur}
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
          <span>{t('remarkCount', { length, max: MAX_LENGTH })}</span>
        </div>
      </div>
    </div>
  );
};

export default TeacherRemarkSection;
