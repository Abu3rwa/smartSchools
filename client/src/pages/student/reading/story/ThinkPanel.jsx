import { useTranslation } from 'react-i18next';
import { QuestionTitle, SaveMark } from './QuestionParts.jsx';

const MAX_ANSWER_LENGTH = 10000;

export const ThinkFeedback = ({ feedback, answer, onAsk }) => {
  const { t } = useTranslation(['reading']);
  if (!answer.trim()) return null;
  return (
    <div className="rs-feedback">
      <button type="button" className="rs-button" disabled={feedback?.loading} onClick={onAsk}>
        {t(feedback?.loading ? 'reading:view.evaluating' : 'reading:view.getFeedback')}
      </button>
      {feedback?.feedback && !feedback.loading ? (
        <p role="status"><strong>{t('reading:view.feedback')}: </strong><span dir="auto">{feedback.feedback}</span></p>
      ) : null}
    </div>
  );
};

const ThinkPanel = ({ questions, index, answers, onAnswer, draftStatus, submitted, feedback, onFeedback, onBack, onNext }) => {
  const { t } = useTranslation(['reading']);
  const question = questions[index];
  const key = String(question._id);
  const answer = String(answers[key] || '');

  return (
    <>
      <div className="rs-panel-top">
        <span>{t('reading:story.thinkCount', { current: index + 1, total: questions.length })}</span>
        {submitted ? null : <SaveMark status={draftStatus} answered={Boolean(answer.trim())} />}
      </div>
      <div className="rs-scroll">
        <QuestionTitle id="rs-think-title" focusKey={key}>{question.question}</QuestionTitle>
        {question.prompt ? <p dir="auto">{question.prompt}</p> : null}
        <textarea
          aria-labelledby="rs-think-title"
          aria-describedby="rs-think-help"
          rows={4}
          dir="auto"
          maxLength={MAX_ANSWER_LENGTH}
          readOnly={submitted}
          value={answer}
          placeholder={submitted ? t('reading:story.leftBlank') : t('reading:view.answerPlaceholder')}
          onChange={(event) => onAnswer(key, event.target.value, 'thinking')}
        />
        {submitted ? (
          <ThinkFeedback feedback={feedback[key]} answer={answer} onAsk={() => onFeedback(key, question.question)} />
        ) : (
          <ul id="rs-think-help" className="rs-help">
            {['answer', 'prove', 'explain'].map((part) => (
              <li key={part}>
                <strong>{t(`reading:story.help.${part}`)}</strong> {t(`reading:story.help.${part}Line`)}
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="rs-panel-foot">
        <button type="button" className="rs-button" onClick={onBack}>{t('reading:questions.back')}</button>
        {onNext ? (
          <button type="button" className="rs-button rs-button--go" onClick={onNext}>{t('reading:questions.next')}</button>
        ) : null}
      </div>
    </>
  );
};

export default ThinkPanel;
