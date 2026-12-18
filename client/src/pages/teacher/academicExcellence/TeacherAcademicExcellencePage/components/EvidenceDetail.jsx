import { useId, useState } from 'react';
import MissedQuestionCard from './MissedQuestionCard';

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

export const SetAsideForm = ({ entry, t, busyId, onSubmit }) => {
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
 * The questions behind one piece of work: missed first (open), then correct
 * (folded). Shared by the history list and the grouped evidence list.
 */
export const QuestionDetail = ({ missed = [], correct = [], t, onFlagQuestion, flagBusyKey = '' }) => {
  const panelId = useId();
  const [missedOpen, setMissedOpen] = useState(true);
  const [correctOpen, setCorrectOpen] = useState(false);
  return (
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
    </>
  );
};
