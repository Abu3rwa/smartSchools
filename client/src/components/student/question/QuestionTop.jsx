import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

/** The one row above a question: the way out, how far, and the clock when there is one. */
const QuestionTop = ({ stopTo, number, total, done, isQuiz = false, children }) => {
  const { t } = useTranslation('studentPractice');
  const place = t(`question.place.${isQuiz ? 'quiz' : 'practice'}${total ? '' : 'Open'}`, { number, total });
  const percent = total ? Math.round((Math.min(done, total) / total) * 100) : 0;
  return (
    <header className="sq-top">
      <Link to={stopTo}>{t('question.stop')}</Link>
      {total ? (
        <div className="sq-bar" role="progressbar" aria-label={t('question.progress')} aria-valuemin={0} aria-valuemax={total} aria-valuenow={Math.min(done, total)}>
          <span style={{ inlineSize: `${percent}%` }} />
        </div>
      ) : <span className="sq-bar is-empty" />}
      {children}
      <p>{place}</p>
    </header>
  );
};

export default QuestionTop;
