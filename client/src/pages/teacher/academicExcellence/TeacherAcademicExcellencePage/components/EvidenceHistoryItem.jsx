import { useId, useState } from 'react';
import InfoTip from './InfoTip';
import { QuestionDetail, SetAsideForm } from './EvidenceDetail';
import { exactPercent, sourceTypeLabelKey } from '../utils/unitResultsPresentation';
import { formatDrawerDate } from '../utils/cellDrawerPresentation';

/**
 * One piece of work in the history: date, assessment name, score and whether
 * it counts. Opening it lists the questions, missed ones first.
 */
const EvidenceHistoryItem = ({
  entry,
  t,
  language = 'en',
  canManage = false,
  onSetAside,
  onUndoSetAside,
  busyId = '',
  onFlagQuestion,
  flagBusyKey = ''
}) => {
  const panelId = useId();
  const [open, setOpen] = useState(false);

  const setAside = entry.setAside || null;
  const missed = Array.isArray(entry.missedQuestions) ? entry.missedQuestions : [];
  const correct = Array.isArray(entry.correctQuestions) ? entry.correctQuestions : [];
  const percent = Number(entry.percent);
  const showPercent = !setAside && entry.percent !== null && entry.percent !== undefined && Number.isFinite(percent);
  const name = entry.sourceTitle || t('unitResults.drawer.noSource');
  const date = formatDrawerDate(entry.date, language);

  return (
    <li className={`ae-work${setAside ? ' is-set-aside' : ''}`}>
      <button
        type="button"
        className="ae-work-toggle"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={t('unitResults.drawer.toggleWork', { name })}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="ae-work-main">
          <span className="ae-work-meta">
            {[date, t(sourceTypeLabelKey(entry.sourceType))].filter(Boolean).join(' · ')}
          </span>
          <span className="ae-work-title" dir="auto">{name}</span>
        </span>
        {showPercent && <span className="ae-work-score">{exactPercent(percent)}%</span>}
        <span className="ae-work-chevron" aria-hidden="true">{open ? '▾' : '▸'}</span>
      </button>

      <div className="ae-work-badges">
        {setAside ? (
          <>
            <span className="ae-badge is-aside"><span aria-hidden="true">⊘</span> {t('responses.setAside.action')}</span>
            <InfoTip text={t('responses.setAside.hint')} label={t('unitResults.drawer.infoLabel', { name: t('responses.setAside.action') })} />
          </>
        ) : (
          <span className={`ae-badge ${entry.countsYear ? 'is-counts' : 'is-practice'}`}>
            <span aria-hidden="true">{entry.countsYear ? '✓' : '○'}</span>{' '}
            {entry.countsYear ? t('unitResults.drawer.countsYear') : t('unitResults.drawer.countsTeaching')}
          </span>
        )}
        {entry.fromSupport && !setAside && (
          <span className="ae-badge is-support">{t('unitResults.drawer.fromSupport')}</span>
        )}
      </div>

      {open && (
        <div id={panelId} className="ae-work-body">
          {setAside ? (
            <>
              <p className="ae-set-aside-reason" dir="auto">{setAside.reason}</p>
              <p className="ae-set-aside-meta">
                {t('responses.setAside.by', {
                  name: setAside.byName || '—',
                  date: formatDrawerDate(setAside.at, language)
                })}
              </p>
              {canManage && onUndoSetAside && (
                <button
                  type="button"
                  className="ae-link-btn"
                  disabled={busyId === entry.id}
                  onClick={() => onUndoSetAside(setAside.id)}
                >
                  {t('responses.setAside.undo')}
                </button>
              )}
            </>
          ) : (
            <>
              <QuestionDetail
                missed={missed}
                correct={correct}
                t={t}
                onFlagQuestion={onFlagQuestion}
                flagBusyKey={flagBusyKey}
              />
              {canManage && onSetAside && entry.sourceId && (
                <SetAsideForm entry={entry} t={t} busyId={busyId} onSubmit={onSetAside} />
              )}
            </>
          )}
        </div>
      )}
    </li>
  );
};

export default EvidenceHistoryItem;
