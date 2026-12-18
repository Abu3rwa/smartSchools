import { useId, useState } from 'react';
import InfoTip from './InfoTip';
import MissedQuestionCard from './MissedQuestionCard';
import { sourceTypeLabelKey } from '../utils/unitResultsPresentation';
import { formatDrawerDate } from '../utils/cellDrawerPresentation';

const QuestionGroupToggle = ({ open, onToggle, controls, label, tone }) => (
  <button
    type="button"
    className={`ae-q-group-toggle is-${tone}`}
    aria-expanded={open}
    aria-controls={controls}
    onClick={onToggle}
  >
    <span className="ae-work-chevron" aria-hidden="true">{open ? '▾' : '▸'}</span>
    {label}
  </button>
);

const SetAsideForm = ({ entry, t, busyId, onSubmit }) => {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const trimmed = reason.trim();

  const submit = async () => {
    if (trimmed.length < 3) return;
    try {
      await onSubmit(entry, trimmed);
      setOpen(false);
      setReason('');
    } catch {
      // The parent reports the failure; the typed reason stays on screen.
    }
  };

  if (!open) {
    return (
      <button
        type="button"
        className="ae-link-btn"
        onClick={() => setOpen(true)}
        title={t('responses.setAside.hint')}
      >
        {t('responses.setAside.action')}
      </button>
    );
  }
  return (
    <div className="ae-set-aside-form">
      <label className="ae-set-aside-label">
        <span>{t('responses.setAside.reasonLabel')}</span>
        <textarea
          rows={2}
          maxLength={500}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder={t('responses.setAside.reasonPlaceholder')}
        />
      </label>
      <div className="ae-set-aside-actions">
        <button
          type="button"
          className="teacher-ae-btn"
          disabled={trimmed.length < 3 || busyId === entry.id}
          onClick={submit}
        >
          {busyId === entry.id ? t('responses.setAside.saving') : t('responses.setAside.confirm')}
        </button>
        <button
          type="button"
          className="teacher-ae-btn"
          disabled={busyId === entry.id}
          onClick={() => { setOpen(false); setReason(''); }}
        >
          {t('responses.setAside.cancel')}
        </button>
      </div>
    </div>
  );
};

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
  const [missedOpen, setMissedOpen] = useState(true);
  const [correctOpen, setCorrectOpen] = useState(false);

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
        {showPercent && <span className="ae-work-score">{Math.round(percent)}%</span>}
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
              {missed.length === 0 && correct.length === 0 && (
                <p className="ae-drawer-muted">{t('unitResults.drawer.noQuestions')}</p>
              )}
              {missed.length > 0 && (
                <div className="ae-q-group">
                  <QuestionGroupToggle
                    tone="missed"
                    open={missedOpen}
                    controls={`${panelId}-missed`}
                    onToggle={() => setMissedOpen((value) => !value)}
                    label={t('unitResults.drawer.missedGroup', { n: missed.length })}
                  />
                  {missedOpen && (
                    <ul id={`${panelId}-missed`} className="ae-q-list">
                      {missed.map((question, index) => (
                        <MissedQuestionCard
                          key={`${question.questionKey}-${index}`}
                          question={question}
                          ordinal={index + 1}
                          t={t}
                          onFlagQuestion={onFlagQuestion}
                          flagBusyKey={flagBusyKey}
                        />
                      ))}
                    </ul>
                  )}
                </div>
              )}
              {correct.length > 0 && (
                <div className="ae-q-group">
                  <QuestionGroupToggle
                    tone="correct"
                    open={correctOpen}
                    controls={`${panelId}-correct`}
                    onToggle={() => setCorrectOpen((value) => !value)}
                    label={t('unitResults.drawer.correctGroup', { n: correct.length })}
                  />
                  {correctOpen && (
                    <ul id={`${panelId}-correct`} className="ae-q-list">
                      {correct.map((question, index) => (
                        <li key={`${question.questionKey}-${index}`} className="ae-q">
                          <p className="ae-q-line is-right">
                            <span aria-hidden="true">✓</span>
                            <span dir="auto">{question.questionText || question.questionKey}</span>
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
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
