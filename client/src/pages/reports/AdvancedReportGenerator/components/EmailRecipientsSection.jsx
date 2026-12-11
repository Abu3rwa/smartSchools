import { useTranslation } from 'react-i18next';
import { RECIPIENT_ROLES, hasFamilyRecipient } from '../reportDeliveryUi';

// Recipients freeze at approval, so once a draft is approved the checkboxes
// have to say so instead of looking like they changed the pending email.
const EmailRecipientsSection = ({ formData, onChange, locked }) => {
  const { t } = useTranslation(['reportGenerator']);

  return (
    <div className="rg-panel">
      <div className="rg-panel-head">
        <h3>{t('recipientsTitle')}</h3>
        <span className="rg-hint">{locked ? t('recipientsLockedHint') : t('recipientsHint')}</span>
      </div>

      <div className="rg-recipients">
        {RECIPIENT_ROLES.map((role) => (
          <label key={role.key} className="rg-check">
            <input
              type="checkbox"
              name={`recipients.${role.key}`}
              checked={!!formData.recipients?.[role.key]}
              onChange={onChange}
              disabled={locked}
            />
            <span>{t(role.labelKey)}</span>
          </label>
        ))}
      </div>

      <p className="rg-data-summary" style={{ marginTop: '8px' }}>
        {t('recipientsRule')}
      </p>

      {!hasFamilyRecipient(formData?.recipients) && (
        <p className="rg-notice is-warn">
          {t('recipientsNoFamily')}
        </p>
      )}

      {locked && (
        <p className="rg-notice is-warn">
          {t('recipientsLockedNotice')}
        </p>
      )}
    </div>
  );
};

export default EmailRecipientsSection;
