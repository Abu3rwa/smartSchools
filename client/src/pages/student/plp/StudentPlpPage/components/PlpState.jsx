import usePlpText from '../hooks/usePlpText';

/** Loading and error of one part of the page. */
const PlpState = ({ state, error, onRetry }) => {
  const { t } = usePlpText();
  if (state === 'loading') {
    return <div className="sp-loading" role="status" aria-label={t('loading')}><span /><span /><span /></div>;
  }
  return (
    <div className="sp-note" role="alert">
      <p>{error}</p>
      <button type="button" className="sp-button" onClick={onRetry}>{t('retry')}</button>
    </div>
  );
};

export default PlpState;
