import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { HiMicrophone } from 'react-icons/hi';
import useReadingDates from '../myReading/useReadingDates.js';
import { ThinkFeedback } from './ThinkPanel.jsx';
import { missedQuestions, resultMessageKey } from './storySteps.js';

const ResultPanel = ({
  score, completedAt, updated, quiz, results, onOpenQuestion, thinking, answers, feedback, onFeedback, readAloudTo, readAloudParts = 0,
}) => {
  const { t } = useTranslation(['reading']);
  const finishedOn = useReadingDates().day(completedAt);
  const missed = missedQuestions(quiz, answers, results);
  const written = thinking.filter((question) => String(answers[String(question._id)] || '').trim());

  return (
    <>
      <div className="rs-scroll">
        <p className="rs-kicker">{finishedOn ? t('reading:story.finishedOn', { date: finishedOn }) : t('reading:story.finished')}</p>
        {score?.totalCount > 0 ? (
          <>
            <h2 className="rs-score">
              {t('reading:story.score', { correct: score.correctCount, total: score.totalCount })}
            </h2>
            <p>{t(`reading:view.${resultMessageKey(score)}`)}</p>
          </>
        ) : <h2>{t('reading:view.answersSaved')}</h2>}
        {updated ? <p className="rs-note">{t('reading:questions.updatedByTeacher')}</p> : null}
        {missed.length ? (
          <ul className="rs-missed" aria-label={t('reading:story.missedLabel')}>
            {missed.map((item) => (
              <li key={item.key}>
                <button type="button" className="rs-result-item" onClick={() => onOpenQuestion(item.index)}>
                  <strong>
                    {t('reading:story.questionNumber', { number: item.index + 1 })}: <bdi>{item.question}</bdi>
                  </strong>
                  <span>{t('reading:story.yourAnswer')}: <bdi>{item.answer}</bdi></span>
                  <span className="rs-look">{t('reading:story.lookInStory')}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : null}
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
      {readAloudTo ? (
        <Link className="rs-button rs-button--dark rs-button--aloud" to={readAloudTo}>
          <HiMicrophone aria-hidden="true" />
          <span className="rs-button-copy">
            <span className="rs-button-title">{t('reading:story.nextAloud')}</span>
            <span className="rs-button-sub">{t('reading:story.nextAloudHint', { count: readAloudParts })}</span>
          </span>
        </Link>
      ) : null}
      <Link className="rs-link" to="/portal/reading">{t('reading:story.backToMine')}</Link>
    </>
  );
};

export default ResultPanel;
