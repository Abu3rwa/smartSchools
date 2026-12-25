import { useTranslation } from 'react-i18next';
import { HiCheck, HiX } from 'react-icons/hi';
import { QuestionTitle, SaveMark } from './QuestionParts.jsx';

const LETTERS = { ltr: 'ABCDEFGHIJ', rtl: 'أبجدهوزحطي' };

const CheckPanel = ({ questions, index, answers, onAnswer, draftStatus, submitted, results, textDirection, onBack, onNext, isLast }) => {
  const { t } = useTranslation(['reading']);
  const question = questions[index];
  const key = String(question._id);
  const chosen = String(answers[key] ?? '');
  const result = submitted ? results?.find(({ questionId }) => String(questionId) === key) : null;
  const position = t('reading:questions.stepOf', { current: index + 1, total: questions.length });

  return (
    <>
      <div className="rs-panel-top">
        <span>{position}</span>
        {submitted ? null : <SaveMark status={draftStatus} answered={chosen !== ''} />}
      </div>
      <div className="rs-bar" aria-hidden="true">
        <span style={{ inlineSize: `${((index + 1) / questions.length) * 100}%` }} />
      </div>
      <div className="rs-scroll">
        <QuestionTitle id="rs-check-title" focusKey={key}>{question.question}</QuestionTitle>
        <div role="radiogroup" aria-labelledby="rs-check-title" className="rs-options" dir={textDirection}>
          {(question.options || []).map((option, optionIndex) => {
            const value = String(optionIndex);
            return (
              <label
                key={value}
                className={`rs-option${chosen === value ? ' is-chosen' : ''}${chosen === value && result && !result.isCorrect ? ' is-wrong' : ''}`}
              >
                <input
                  type="radio"
                  name={`rs-check-${key}`}
                  checked={chosen === value}
                  disabled={submitted}
                  onChange={() => onAnswer(key, value, 'quiz')}
                />
                <span className="rs-letter" aria-hidden="true">{LETTERS[textDirection][optionIndex] || optionIndex + 1}</span>
                <span dir="auto">{option}</span>
              </label>
            );
          })}
        </div>
        {result ? (
          <p className={`rs-verdict${result.isCorrect ? ' is-right' : ''}`}>
            {result.isCorrect ? <HiCheck aria-hidden="true" /> : <HiX aria-hidden="true" />}
            <span>{t(result.isCorrect ? 'reading:story.right' : 'reading:story.wrong')}</span>
          </p>
        ) : null}
      </div>
      <div className="rs-panel-foot">
        <button type="button" className="rs-button" onClick={onBack}>{t('reading:questions.back')}</button>
        <button type="button" className="rs-button rs-button--go" onClick={onNext}>
          {t(isLast ? (submitted ? 'reading:story.seeResult' : 'reading:questions.review') : 'reading:questions.next')}
        </button>
      </div>
    </>
  );
};

export default CheckPanel;
