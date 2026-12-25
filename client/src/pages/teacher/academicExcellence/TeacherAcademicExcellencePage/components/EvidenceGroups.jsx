import { useId, useState } from 'react';
import { QuestionDetail, SetAsideForm } from './EvidenceDetail';
import { exactPercent, sourceTypeLabelKey } from '../utils/unitResultsPresentation';
import { formatDrawerDate } from '../utils/cellDrawerPresentation';
import { groupEvidenceRows, rowHasDetail } from '../utils/teachingDrawer';

const points = (value) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return '';
  return String(Math.round(n * 10) / 10);
};

const RowScore = ({ row, t }) => {
  if (row.possible > 0) {
    return (
      <span className="ae-td-ev-score">
        <span dir="ltr">{points(row.correct)} / {points(row.possible)}</span>{' '}
        <span className="ae-td-ev-rightword">{t('unitResults.evidenceList.right')}</span>
      </span>
    );
  }
  if (Number.isFinite(Number(row.percent)) && row.percent !== null) {
    return <span className="ae-td-ev-score" dir="ltr">{exactPercent(row.percent)}%</span>;
  }
  return null;
};

const EvidenceRow = ({
  row,
  t,
  language,
  canManage,
  onSetAside,
  onUndoSetAside,
  busyId,
  onFlagQuestion,
  flagBusyKey
}) => {
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const canSetAside = canManage && Boolean(onSetAside);
  const expandable = rowHasDetail(row, { canSetAside });
  const typeLabel = row.sourceType ? t(sourceTypeLabelKey(row.sourceType)) : '';
  const title = row.sourceTitle || typeLabel || t('unitResults.drawer.noSource');
  const meta = [formatDrawerDate(row.date, language) || t('unitResults.evidenceList.noDate'), typeLabel]
    .filter(Boolean)
    .join(' · ');
  const entryBusyId = row.entry?.id || '';

  const headInner = (
    <>
      <span className="ae-td-ev-main">
        <span className="ae-td-ev-meta">{meta}</span>
        <span className="ae-td-ev-title" dir="auto">{title}</span>
      </span>
      <RowScore row={row} t={t} />
      {expandable && <span className="ae-td-chev" aria-hidden="true">{open ? '▾' : '▸'}</span>}
    </>
  );

  return (
    <li className={`ae-td-ev${row.counted ? ' is-counted' : ' is-skip'}${row.stale ? ' is-old' : ''}`}>
      {expandable ? (
        <button
          type="button"
          className="ae-td-ev-head"
          aria-expanded={open}
          aria-controls={panelId}
          aria-label={t('unitResults.drawer.toggleWork', { name: title })}
          onClick={() => setOpen((value) => !value)}
        >
          {headInner}
        </button>
      ) : (
        <div className="ae-td-ev-head">{headInner}</div>
      )}

      <div className="ae-td-ev-badges">
        {row.counted ? (
          <>
            <span className="ae-td-badge is-count"><span aria-hidden="true">✓</span> {t('unitResults.drawer.trendKey.counted')}</span>
            {row.stale && <span className="ae-td-badge is-old">{t('unitResults.teaching.stale')}</span>}
          </>
        ) : (
          <>
            <span className="ae-td-badge is-skip"><span aria-hidden="true">–</span> {t('unitResults.teaching.notCounted')}</span>
            {row.reason && <span className="ae-td-reason">{t(`unitResults.evidenceList.reason.${row.reason}`)}</span>}
          </>
        )}
        {row.entry?.fromSupport && !row.setAside && (
          <span className="ae-td-badge is-support">{t('unitResults.drawer.fromSupport')}</span>
        )}
      </div>

      {expandable && open && (
        <div id={panelId} className="ae-td-ev-more ae-work-body">
          {row.setAside ? (
            <>
              <p className="ae-set-aside-reason" dir="auto">{row.setAside.reason}</p>
              <p className="ae-set-aside-meta">
                {t('responses.setAside.by', {
                  name: row.setAside.byName || '—',
                  date: formatDrawerDate(row.setAside.at, language)
                })}
              </p>
              {canManage && onUndoSetAside && (
                <button
                  type="button"
                  className="ae-link-btn"
                  disabled={busyId === entryBusyId}
                  onClick={() => onUndoSetAside(row.setAside.id)}
                >
                  {t('responses.setAside.undo')}
                </button>
              )}
            </>
          ) : (
            <>
              <QuestionDetail
                missed={row.missedQuestions}
                correct={row.correctQuestions}
                t={t}
                onFlagQuestion={onFlagQuestion}
                flagBusyKey={flagBusyKey}
              />
              {canSetAside && row.entry?.sourceId && (
                <SetAsideForm entry={row.entry} t={t} busyId={busyId} onSubmit={onSetAside} />
              )}
            </>
          )}
        </div>
      )}
    </li>
  );
};

/**
 * The work behind the score in two groups, counted first: "In the score"
 * (or "Used so far" for an early read) and "Not in the score" with the plain
 * reason. Rows with questions or a set-aside record open for detail.
 */
const EvidenceGroups = ({
  rows = [],
  early = false,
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
}) => {
  const { counted, notCounted } = groupEvidenceRows(rows);
  const rowProps = { t, language, canManage, onSetAside, onUndoSetAside, busyId, onFlagQuestion, flagBusyKey };
  return (
    <section className="ae-td-section" data-testid="ae-history" aria-busy={loading}>
      <h3 className="ae-td-h3">{t('unitResults.drawer.history')}</h3>
      {loading && (
        <div className="ae-skeleton-list" role="status" aria-label={t('unitResults.drawer.historyLoading')}>
          {[0, 1, 2].map((index) => <span key={index} className="ae-skeleton-row" />)}
        </div>
      )}
      {!loading && error && (
        <div className="ae-drawer-state">
          <p className="ae-drawer-error" role="alert">{t('unitResults.drawer.historyFailed')}</p>
          {onRetry && (
            <button type="button" className="ae-td-btn" onClick={onRetry}>
              {t('unitResults.drawer.historyRetry')}
            </button>
          )}
        </div>
      )}
      {!loading && !error && rows.length === 0 && (
        <p className="ae-td-emptybox">{t('unitResults.drawer.historyEmpty')}</p>
      )}
      {!loading && counted.length > 0 && (
        <>
          <p className="ae-td-group">
            <span className={`ae-td-gd ${early ? 'is-early' : 'is-met'}`} aria-hidden="true">{early ? '~' : '✓'}</span>
            {t(early ? 'unitResults.evidenceList.usedSoFar' : 'unitResults.evidenceList.inScore', { n: counted.length })}
          </p>
          <ul className="ae-td-evlist">
            {counted.map((row) => <EvidenceRow key={row.key} row={row} {...rowProps} />)}
          </ul>
        </>
      )}
      {!loading && notCounted.length > 0 && (
        <>
          <p className="ae-td-group">
            <span className="ae-td-gd is-none" aria-hidden="true">–</span>
            {t('unitResults.evidenceList.notInScore', { n: notCounted.length })}
          </p>
          <ul className="ae-td-evlist">
            {notCounted.map((row) => <EvidenceRow key={row.key} row={row} {...rowProps} />)}
          </ul>
        </>
      )}
    </section>
  );
};

export default EvidenceGroups;
