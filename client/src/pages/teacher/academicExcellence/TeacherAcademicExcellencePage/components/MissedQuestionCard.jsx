import { buildMissedQuestionView } from '../utils/missedQuestionView';

const snippet = (value, max = 80) => {
  const text = String(value || '').replace(/\s+/g, ' ').trim();
  return text.length > max ? `${text.slice(0, max)}…` : text;
};

/**
 * One missed question in full: the whole stem (passages and quoted sentences
 * included), every option in the order the student saw it, the student's pick
 * and the correct answer marked with an icon and words, then a one-line summary.
 */
const MissedQuestionCard = ({ question, ordinal, t, onFlagQuestion, flagBusyKey = '' }) => {
  const view = buildMissedQuestionView(question, t, { ordinal });
  const flagKey = `flag:${question.questionKey}`;
  return (
    <li className="ae-mcard">
      <p className="ae-mcard-heading">{view.heading}</p>
      <p className="ae-q-stem" dir="auto">{view.stem}</p>

      {view.options.length > 0 && (
        <ul className="ae-options" aria-label={t('unitResults.drawer.optionsLabel')}>
          {view.options.map((option) => (
            <li key={option.key} className={`ae-option is-${option.state}`} aria-label={option.aria}>
              <span className="ae-option-mark" aria-hidden="true">{option.icon}</span>
              <span className="ae-option-text" dir="auto">
                <span className="ae-option-label">{option.label}.</span> {option.text}
              </span>
              {option.notes.length > 0 && (
                <span className="ae-option-note" aria-hidden="true">{option.notes.join(' · ')}</span>
              )}
            </li>
          ))}
        </ul>
      )}

      {view.answerBoxes.map((box) => (
        <div
          key={box.tone}
          className={`ae-answer-box is-${box.tone}`}
          aria-label={`${box.label}: ${box.text}`}
        >
          <span className="ae-option-mark" aria-hidden="true">{box.icon}</span>
          <span>
            <span className="ae-answer-label">{box.label}</span>
            <span className="ae-answer-text" dir="auto">{box.text}</span>
          </span>
        </div>
      ))}

      {view.note && <p className="ae-drawer-muted">{view.note}</p>}
      <p className="ae-mcard-summary" dir="auto">{view.summary}</p>

      {onFlagQuestion && question.questionKey && (
        <button
          type="button"
          className="ae-link-btn"
          disabled={Boolean(flagBusyKey)}
          title={t('unitResults.itemAnalysis.flag.title')}
          aria-label={t('unitResults.drawer.flagQuestionAria', { question: snippet(view.stem) })}
          onClick={() => onFlagQuestion(question)}
        >
          {flagBusyKey === flagKey
            ? t('unitResults.itemAnalysis.flag.flagging')
            : t('unitResults.itemAnalysis.flag.action')}
        </button>
      )}
    </li>
  );
};

export default MissedQuestionCard;
