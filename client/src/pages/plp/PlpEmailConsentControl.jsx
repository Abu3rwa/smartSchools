import { useTranslation } from 'react-i18next';
import usePlpEmailConsent from './usePlpEmailConsent';

export default function PlpEmailConsentControl({ studentId = '' }) {
    const { t, i18n } = useTranslation('plp');
    const { consent, loading, saving, error, setOptIn } = usePlpEmailConsent(studentId);

    const formatDate = (value) => new Date(value).toLocaleDateString(i18n.language);

    return (
        <section className="plp-section">
            <h2>{t('consent.title')}</h2>
            {loading && <p>{t('consent.loading')}</p>}
            {error && (
                <p role="alert" style={{ color: 'var(--danger, #b42318)' }}>
                    {error.message || t(error.kind === 'save' ? 'consent.saveFailed' : 'consent.loadFailed')}
                </p>
            )}
            {!loading && consent && (
                <>
                    <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                        <input
                            type="checkbox"
                            checked={consent.optedIn}
                            disabled={saving}
                            onChange={(event) => setOptIn(event.target.checked)}
                        />
                        <span>{t('consent.agreement', { email: consent.recipientEmail })}</span>
                    </label>
                    {consent.optedInAt && consent.optedIn && (
                        <div className="plp-evidence-meta">{t('consent.optedInOn', { date: formatDate(consent.optedInAt) })}</div>
                    )}
                    {!consent.optedIn && consent.revokedAt && (
                        <div className="plp-evidence-meta">
                            {t('consent.optedOutOn', { date: formatDate(consent.revokedAt) })}
                        </div>
                    )}
                    {!consent.optedIn && !consent.revokedAt && (
                        <div className="plp-evidence-meta">{t('consent.noPreference')}</div>
                    )}
                </>
            )}
        </section>
    );
}
