import { useState } from 'react';

/**
 * The student's next step, with the actions that act on this student, and the
 * class-wide suggestion folded into one line underneath.
 */
const NextStepCard = ({
  t,
  text,
  actions = [],
  moreActions = [],
  statusText = '',
  savedText = '',
  wholeClass
}) => {
  const [classOpen, setClassOpen] = useState(false);
  return (
    <section className="ae-next" aria-label={t('unitResults.drawer.suggestedStudent')}>
      <h3>{t('unitResults.drawer.suggestedStudent')}</h3>
      <p className="ae-next-text">{text}</p>

      {actions.length > 0 && (
        <div className="ae-next-actions">
          {actions.map((action) => (
            <button
              key={action.key}
              type="button"
              className={action.primary ? 'teacher-ae-btn-primary' : 'teacher-ae-btn'}
              disabled={action.disabled}
              title={action.disabled ? action.disabledTitle : undefined}
              onClick={action.onClick}
            >
              {action.label}
            </button>
          ))}
        </div>
      )}

      {moreActions.length > 0 && (
        <details className="ae-next-more">
          <summary>{t('unitResults.drawer.moreActions')}</summary>
          <div className="ae-next-actions">
            {moreActions.map((action) => (
              <button
                key={action.key}
                type="button"
                className={action.primary ? 'teacher-ae-btn-primary' : 'teacher-ae-btn'}
                disabled={action.disabled}
                title={action.disabled ? action.disabledTitle : undefined}
                onClick={action.onClick}
              >
                {action.label}
              </button>
            ))}
          </div>
        </details>
      )}

      {statusText && <p className="ae-drawer-muted" role="status">{statusText}</p>}
      {savedText && <p className="ae-drawer-saved" role="status">{savedText}</p>}

      {wholeClass && (
        <div className="ae-next-class">
          <button
            type="button"
            className="ae-next-class-toggle"
            aria-expanded={classOpen}
            onClick={() => setClassOpen((value) => !value)}
          >
            <span className="ae-work-chevron" aria-hidden="true">{classOpen ? '▾' : '▸'}</span>
            {wholeClass.summary}
          </button>
          {classOpen && (
            <div className="ae-next-class-body">
              <p>{wholeClass.detail}</p>
              <p>{wholeClass.suggestion}</p>
            </div>
          )}
        </div>
      )}
    </section>
  );
};

export default NextStepCard;
