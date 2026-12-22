import { useTranslation } from 'react-i18next';
import {
  HiOutlineCheckCircle,
  HiOutlineClock,
  HiOutlineMinusCircle,
  HiOutlineXCircle,
} from 'react-icons/hi';
import { questionPoints, questionVerdict } from './questionResult';
import './QuizQuestionResults.css';

const VERDICTS = {
  review: { Icon: HiOutlineClock, label: 'student.results.awaitingReview' },
  correct: { Icon: HiOutlineCheckCircle, label: 'student.results.correct' },
  partial: { Icon: HiOutlineMinusCircle, label: 'student.results.partial' },
  incorrect: { Icon: HiOutlineXCircle, label: 'student.results.incorrect' },
  unanswered: { Icon: HiOutlineMinusCircle, label: 'student.results.noAnswer' },
  unmarked: { Icon: HiOutlineClock, label: 'student.results.unmarked' },
};

/**
 * A student's marked questions: their answer, the correct answer, the points and
 * the feedback. The same cards serve in-app quizzes and Google Forms.
 */
const QuizQuestionResults = ({ questions = [], headingLevel: Heading = 'h2' }) => {
  const { t, i18n } = useTranslation(['assignments']);
  const numbers = new Intl.NumberFormat(
    i18n.language?.startsWith('ar') ? 'ar-EG-u-nu-arab' : 'en-GB',
    { maximumFractionDigits: 2 },
  );

  return (
    <section className="result-questions" aria-label={t('student.results.question')}>
      {questions.map((question, index) => {
        const verdict = questionVerdict(question);
        const points = questionPoints(question);
        const { Icon, label } = VERDICTS[verdict];
        const feedback = question.feedback || question.explanation;
        return (
          <article className={`result-question ${verdict}`} key={question.id || index}>
            <div className="result-question-head">
              <Heading>{t('student.results.question')} {numbers.format(index + 1)}</Heading>
              <span className={`result-verdict ${verdict}`}>
                <Icon size={16} aria-hidden="true" />
                {t(label)}
                {points ? (
                  <span className="result-points">
                    {t('student.results.points', {
                      score: numbers.format(points.score),
                      max: numbers.format(points.max),
                    })}
                  </span>
                ) : null}
              </span>
            </div>
            <p className="result-question-text" dir="auto">{question.questionText}</p>
            <dl className="result-answer-grid">
              <div>
                <dt>{t('student.results.yourAnswer')}</dt>
                <dd dir="auto">{question.studentAnswer || t('student.results.noAnswer')}</dd>
              </div>
              {!question.requiresTeacherReview && question.correctAnswer ? (
                <div>
                  <dt>{t('student.results.correctAnswer')}</dt>
                  <dd dir="auto">{question.correctAnswer}</dd>
                </div>
              ) : null}
            </dl>
            {feedback ? (
              <div className="result-feedback">
                <p className="result-feedback-label">{t('student.results.feedback')}</p>
                <p dir="auto">{feedback}</p>
              </div>
            ) : null}
          </article>
        );
      })}
    </section>
  );
};

export default QuizQuestionResults;
