import EvidenceHistoryItem from './EvidenceHistoryItem';

/**
 * Newest-first list of the work behind a student's status, with a skeleton
 * while it loads and a next step when it is empty or could not be loaded.
 */
const EvidenceHistory = ({
  history = [],
  loading = false,
  error = '',
  t,
  language,
  canManage = false,
  onSetAside,
  onUndoSetAside,
  busyId = '',
  onFlagQuestion,
  flagBusyKey = '',
  onRetry
}) => (
  <section className="ae-drawer-section" data-testid="ae-history" aria-busy={loading}>
    <h3>{t('unitResults.drawer.history')}</h3>
    {loading && (
      <div className="ae-skeleton-list" role="status" aria-label={t('unitResults.drawer.historyLoading')}>
        {[0, 1, 2].map((index) => <span key={index} className="ae-skeleton-row" />)}
      </div>
    )}
    {!loading && error && (
      <div className="ae-drawer-state">
        <p className="ae-drawer-error" role="alert">{t('unitResults.drawer.historyFailed')}</p>
        {onRetry && (
          <button type="button" className="teacher-ae-btn" onClick={onRetry}>
            {t('unitResults.drawer.historyRetry')}
          </button>
        )}
      </div>
    )}
    {!loading && !error && history.length === 0 && (
      <p className="ae-drawer-state">{t('unitResults.drawer.historyEmpty')}</p>
    )}
    {!loading && !error && history.length > 0 && (
      <ul className="ae-work-list">
        {history.map((entry) => (
          <EvidenceHistoryItem
            key={entry.id}
            entry={entry}
            t={t}
            language={language}
            canManage={canManage}
            onSetAside={onSetAside}
            onUndoSetAside={onUndoSetAside}
            busyId={busyId}
            onFlagQuestion={onFlagQuestion}
            flagBusyKey={flagBusyKey}
          />
        ))}
      </ul>
    )}
  </section>
);

export default EvidenceHistory;
