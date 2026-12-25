import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ThinkFeedback } from './ThinkPanel.jsx';
import { resultMessageKey } from './storySteps.js';

const ResultPanel = ({ score, updated, thinking, answers, feedback, onFeedback, readAloudTo }) => {
  const { t } = useTranslation(['reading']);
  const written = thinking.filter((question) => String(answers[String(question._id)] || '').trim());

  return (
    <>
      <div className="rs-scroll">
        <p className="rs-kicker">{t('reading:story.finished')}</p>
        {score?.totalCount > 0 ? (
          <>
            <h2 className="rs-score">
              {t('reading:story.score', { correct: score.correctCount, total: score.totalCount })}
            </h2>
            <p>{t(`reading:view.${resultMessageKey(score)}`)}</p>
          </>
        ) : <h2>{t('reading:view.answersSaved')}</h2>}
        {updated ? <p className="rs-note">{t('reading:questions.updatedByTeacher')}</p> : null}
        {written.length ? <h3>{t('reading:story.yourThinking')}</h3> : null}
        {written.map((question) => {
          const key = String(question._id);
          return (
            <div key={key} className="rs-result-item">
              <strong dir="auto">{question.question}</strong>
              <p dir="auto">{answers[key]}</p>
              <ThinkFeedback feedback={feedback[key]} answer={answers[key]} onAsk={() => onFeedback(key, question.question)} />
            </div>
          );
        })}
      </div>
      {readAloudTo ? <Link className="rs-button rs-button--dark" to={readAloudTo}>{t('reading:story.nextAloud')}</Link> : null}
      <Link className="rs-link" to="/portal/reading">{t('reading:story.backToMine')}</Link>
    </>
  );
};

export default ResultPanel;
