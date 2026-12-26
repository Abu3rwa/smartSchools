import { useTranslation } from 'react-i18next';
import AnswerMark from '../../../../components/student/answers/AnswerMark';
import AnswerWords from '../../../../components/student/answers/AnswerWords';
import { isWaiting, questionWords, reasonOf, rightWords, studentWords } from '../../../../components/student/answers/answerText';
import MarkedText from '../../../../components/student/question/MarkedText';
import useQuizResult from '../hooks/useQuizResult';
import { orderedQuestions } from './studentAssignmentView';

const Question = ({ entry }) => {
  const { t } = useTranslation(['assignments', 'studentPractice']);
  const { item, state, number, points, comment } = entry;
  const right = state === 'right' ? null : rightWords(item);
  const reason = state === 'right' ? '' : reasonOf(item);
  return (
    <li className={`asg-question is-${state}`}>
      <p className={`sa-state is-${state}`}>
        <AnswerMark state={state} size={22} />
        <span>
          {t(`myPage.question.${state}`, { number })}
          {points ? ` (${t('myPage.points', points)})` : ''}
        </span>
      </p>
      <h3 dir="auto"><MarkedText>{questionWords(item)}</MarkedText></h3>
      <div className="asg-answer"><span>{t('myPage.yourAnswer')}</span> <AnswerWords words={studentWords(item)} /></div>
      {right ? <div className="asg-answer is-right"><span>{t('myPage.rightAnswer')}</span> <AnswerWords words={right} /></div> : null}
      {isWaiting(item) ? <p className="asg-why">{t('studentPractice:history.waiting')}</p> : null}
      {reason ? <p className="asg-why" dir="auto"><MarkedText>{reason}</MarkedText></p> : null}
      {comment ? <p className="asg-why"><strong>{t('myPage.teacherSays')}</strong> <bdi>{comment}</bdi></p> : null}
    </li>
  );
};

/** The questions of a marked quiz: the mistakes first. */
const YourAnswers = ({ assignmentId, quizId }) => {
  const { t } = useTranslation(['assignments', 'studentPractice']);
  const { status, result, retry } = useQuizResult({ assignmentId, quizId });
  const questions = orderedQuestions(result?.questions);
  if (status === 'ready' && questions.length === 0) return null;

  return (
    <section aria-labelledby="asg-answers">
      <h2 id="asg-answers">{t('myPage.answers')}</h2>
      {status === 'loading' ? <div className="sp-loading" role="status" aria-label={t('myPage.answersLoading')}><span /><span /></div> : null}
      {status === 'waiting' ? <p className="asg-line" role="status">{t('myPage.sent.release')}</p> : null}
      {status === 'failed' ? (
        <div className="asg-line" role="alert">
          <p>{t('myPage.answersFailed')}</p>
          <button type="button" className="sp-button sp-button--quiet" onClick={retry}>{t('myPage.tryAgain')}</button>
        </div>
      ) : null}
      {status === 'ready' ? (
        <>
          {result.answerKeyHidden ? <p className="asg-line">{t('myPage.keyHidden')}</p> : null}
          <ul className="asg-questions">
            {questions.map((entry) => <Question key={entry.id} entry={entry} />)}
          </ul>
        </>
      ) : null}
    </section>
  );
};

export default YourAnswers;
