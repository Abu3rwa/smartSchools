import usePlpEmailConsent from '../../../../plp/usePlpEmailConsent';
import usePlpText from '../hooks/usePlpText';

/** The student says yes or no to emails about their goals. */
const PlpEmailChoice = () => {
  const { t, madeOn } = usePlpText();
  const { consent, loading, saving, error, setOptIn } = usePlpEmailConsent();

  const note = () => {
    if (consent.optedIn) return consent.optedInAt ? t('email.on', { date: madeOn(consent.optedInAt) }) : '';
    return consent.revokedAt ? t('email.off', { date: madeOn(consent.revokedAt) }) : t('email.none');
  };

  return (
    <section className="student-plp-email" aria-labelledby="student-plp-email">
      <h2 id="student-plp-email">{t('email.title')}</h2>
      {loading ? <p role="status">{t('loading')}</p> : null}
      {error ? <p role="alert">{t(error.kind === 'save' ? 'email.saveError' : 'email.loadError')}</p> : null}
      {consent ? (
        <>
          <label>
            <input
              type="checkbox"
              checked={Boolean(consent.optedIn)}
              disabled={saving}
              onChange={(event) => setOptIn(event.target.checked)}
            />
            <span>{t('email.agree')} <bdi>{consent.recipientEmail}</bdi></span>
          </label>
          <p>{note()}</p>
        </>
      ) : null}
    </section>
  );
};

export default PlpEmailChoice;
