import { useTranslation } from 'react-i18next';
import { HiOutlineSparkles } from 'react-icons/hi';
import { editFor, scoreIsValid } from '../../utils/quizResponsesModel';

const RESULT_ICON = { correct: '✓', incorrect: '✕', partial: '◐', waiting: '◷', not_answered: '–', neutral: '–' };
const RESULT_KEY = {
  correct: 'quizResponses.result.correct',
  incorrect: 'quizResponses.result.incorrect',
  partial: 'quizResponses.result.partial',
  waiting: 'quizResponses.result.waiting',
  not_answered: 'quizResponses.result.notAnswered',
  neutral: 'quizResponses.result.neutral'
};

const num = (value) => (Number.isFinite(Number(value)) ? Number(value) : null);

// The card colour follows the score the teacher is about to approve: full marks
// green, partial amber, zero red, nothing scored yet neutral.
const cardTone = (answer, edit) => {
  if (answer.kind === 'short') {
    if (answer.result === 'not_answered') return 'empty';
    if (scoreIsValid(answer, edit)) {
      const score = Number(edit.score);
      if (score >= answer.points) return 'correct';
      return score > 0 ? 'partial' : 'incorrect';
    }
    return 'neutral';
  }
  if (answer.result === 'correct') return 'correct';
  if (answer.result === 'incorrect') return 'incorrect';
  if (answer.result === 'not_answered') return 'empty';
  return 'neutral';
};

const Mark = ({ ok }) => <span className="qr-mark" aria-hidden="true">{ok ? '✓' : '✕'}</span>;

/** Matching, ordering, fill-in-the-blank and numeric answers, part by part, from the stored detail. */
const StructuredAnswer = ({ answer, t }) => {
  const detail = answer.gradingDetail;
  if (!detail) return null;
  if (detail.type === 'matching') {
    return (
      <ul className="qr-parts">
        {detail.pairs.map((pair) => (
          <li key={pair.left} className={`qr-part ${pair.matched ? 'is-correct' : 'is-incorrect'}`}>
            <Mark ok={pair.matched} />
            <span dir="auto">
              {pair.left} → <strong>{pair.chosen || t('quizResponses.noAnswer')}</strong>
              {!pair.matched && <> · {t('quizResponses.expected')}: {pair.expected}</>}
            </span>
          </li>
        ))}
      </ul>
    );
  }
  if (detail.type === 'ordering') {
    return (
      <ol className="qr-parts">
        {detail.order.map((item) => {
          const ok = item.position === item.expectedPosition;
          return (
            <li key={item.id} className={`qr-part ${ok ? 'is-correct' : 'is-incorrect'}`}>
              <Mark ok={ok} />
              <span dir="auto">
                {item.position}. {item.text}
                {!ok && <> · {t('quizResponses.shouldBe', { position: item.expectedPosition })}</>}
              </span>
            </li>
          );
        })}
      </ol>
    );
  }
  if (detail.type === 'fill_in_blank') {
    return (
      <ul className="qr-parts">
        {detail.blanks.map((blank) => (
          <li key={blank.id} className={`qr-part ${blank.matched ? 'is-correct' : 'is-incorrect'}`}>
            <Mark ok={blank.matched} />
            <span dir="auto">
              {blank.id}: <strong>{blank.given || t('quizResponses.noAnswer')}</strong>
              {!blank.matched && <> · {t('quizResponses.expected')}: {(blank.accepts || []).join(' / ')}</>}
            </span>
          </li>
        ))}
      </ul>
    );
  }
  if (detail.type === 'numeric') {
    const ok = answer.result === 'correct';
    return (
      <ul className="qr-parts">
        <li className={`qr-part ${ok ? 'is-correct' : 'is-incorrect'}`}>
          <Mark ok={ok} />
          <span dir="auto">
            <strong>{answer.studentAnswer || t('quizResponses.noAnswer')}</strong>
            {!ok && detail.display && <> · {t('quizResponses.expected')}: {detail.display}</>}
          </span>
        </li>
      </ul>
    );
  }
  return null;
};

const ObjectiveBody = ({ answer, t }) => {
  if (answer.options.length > 0) {
    return (
      <ul className="qr-options" aria-label={t('quizResponses.optionsLabel')}>
        {answer.options.map((option) => {
          const wrong = option.isChosen && !option.isCorrect;
          const state = option.isCorrect ? 'correct' : (wrong ? 'incorrect' : 'plain');
          const notes = [
            option.isChosen ? t('quizResponses.studentsAnswer') : '',
            option.isCorrect && (wrong || !option.isChosen || answer.result !== 'correct')
              ? t('quizResponses.correctAnswer') : ''
          ].filter(Boolean);
          const spoken = [
            t('quizResponses.optionWord', { label: option.label }),
            option.text,
            option.isChosen ? t('quizResponses.studentsAnswer') : '',
            option.isCorrect ? t('quizResponses.correctAnswer') : '',
            wrong ? t('quizResponses.incorrectWord') : ''
          ].filter(Boolean).join(', ');
          return (
            <li key={`${option.label}-${option.text}`} className={`qr-option is-${state}${option.isChosen ? ' is-chosen' : ''}`} aria-label={spoken}>
              <span className="qr-mark" aria-hidden="true">{option.isCorrect ? '✓' : (wrong ? '✕' : '')}</span>
              <span className="qr-option__text" dir="auto"><b>{option.label}.</b> {option.text}</span>
              {notes.length > 0 && <span className="qr-option__note" aria-hidden="true">{notes.join(' · ')}</span>}
            </li>
          );
        })}
      </ul>
    );
  }
  if (answer.gradingDetail) return <StructuredAnswer answer={answer} t={t} />;

  const tone = answer.result === 'correct' ? 'correct' : (answer.result === 'incorrect' ? 'incorrect' : 'neutral');
  return (
    <div className="qr-plain">
      <p className={`qr-answerbox is-${tone}`}>
        <span className="qr-answerbox__label">{t('quizResponses.studentsAnswer')}</span>
        <span dir="auto">{answer.isBlank ? t('quizResponses.noAnswer') : answer.studentAnswer}</span>
      </p>
      {answer.expected && answer.result !== 'correct' && (
        <p className="qr-answerbox is-correct">
          <span className="qr-answerbox__label">{t('quizResponses.correctAnswer')}</span>
          <span dir="auto">{answer.expected}</span>
        </p>
      )}
      {answer.optionsMissing && <p className="qr-note">{t('quizResponses.choicesUnavailable')}</p>}
    </div>
  );
};

const ShortBody = ({ answer, student, edit, readOnly, onEdit, t }) => {
  const reference = answer.modelAnswer || (answer.acceptedAnswers || []).join(' | ') || answer.expected;
  const suggestion = answer.suggestion;
  return (
    <div className="qr-short">
      <p className={`qr-answerbox is-student${answer.isBlank ? ' is-empty' : ''}`}>
        <span className="qr-answerbox__label">{t('quizResponses.studentsAnswer')}</span>
        <span dir="auto">{answer.isBlank ? t('quizResponses.noAnswer') : answer.studentAnswer}</span>
      </p>
      {reference && (
        <p className="qr-expected">
          <span className="qr-answerbox__label">{t('quizResponses.expected')}</span>
          <span dir="auto">{reference}</span>
        </p>
      )}
      {answer.rubric && (
        <details className="qr-reference">
          <summary>{t('assignments:googleForms.grading.reference')}</summary>
          <p dir="auto">{answer.rubric}</p>
        </details>
      )}
      {suggestion && (
        <p className="qr-suggestion">
          <HiOutlineSparkles aria-hidden="true" />
          <span>
            {suggestion.source === 'answer_key'
              ? <span className="qr-badge is-key">{t('quizResponses.matchesKey')}</span>
              : null}{' '}
            {t('assignments:googleForms.grading.aiSuggested', { score: suggestion.score, max: answer.points })}
            {suggestion.feedback && <span className="qr-suggestion__feedback" dir="auto">{suggestion.feedback}</span>}
          </span>
        </p>
      )}
      {answer.reviewStatus === 'stale' && (
        <p className="qr-note is-warn">{t('assignments:googleForms.grading.staleNotice')}</p>
      )}
      {answer.error && <p className="qr-note is-error" role="alert">{answer.error}</p>}
      {answer.reviewStatus === 'auto' && <p className="qr-note">{t('quizResponses.autoMarked')}</p>}

      {!readOnly && (
        <div className="qr-edit">
          <label className="qr-edit__score">
            <span>{t('assignments:googleForms.grading.score')}</span>
            <input
              type="number"
              min={0}
              max={answer.points}
              step={0.5}
              inputMode="decimal"
              value={edit.score}
              onChange={(event) => onEdit(student.id, answer, { score: event.target.value })}
              aria-label={t('quizResponses.scoreFor', { n: answer.number })}
            />
            <span className="qr-edit__max">/ {answer.points}</span>
          </label>
          <label className="qr-edit__feedback">
            <span>{t('assignments:googleForms.grading.feedback')}</span>
            <textarea
              rows={2}
              maxLength={1000}
              dir="auto"
              value={edit.feedback}
              onChange={(event) => onEdit(student.id, answer, { feedback: event.target.value })}
            />
          </label>
        </div>
      )}
    </div>
  );
};

/**
 * One question of a student's paper, marked: the question as the student saw
 * it, every choice with their pick and the key (icon plus words, never colour
 * alone), the points, and for typed answers the editor in the same card.
 */
const AnswerCard = ({ answer, student, edits, onEdit, readOnly = false, canOverride = false, overrideBusy = false, onOverride }) => {
  const { t } = useTranslation(['assignments']);
  const edit = editFor(edits, student.id, answer);
  const tone = cardTone(answer, edit);
  const shownResult = answer.kind === 'short' && scoreIsValid(answer, edit) && answer.result !== 'not_answered'
    ? (Number(edit.score) >= answer.points ? 'correct' : (Number(edit.score) > 0 ? 'partial' : 'incorrect'))
    : answer.result;
  const earned = answer.kind === 'short'
    ? (scoreIsValid(answer, edit) ? Number(edit.score) : num(answer.earned))
    : num(answer.earned);
  const override = answer.override;

  return (
    <li id={`qr-${student.id}-${answer.id}`} className={`qr-card is-${tone}`} tabIndex={-1}>
      <header className="qr-card__head">
        <span className="qr-card__num">{answer.number}</span>
        <div className="qr-card__title">
          {answer.passage && (
            <details className="qr-passage">
              <summary dir="auto">{answer.passage.title || t('quizResponses.passage')}</summary>
              <p dir="auto">{answer.passage.text}</p>
            </details>
          )}
          <p className="qr-card__text" dir="auto">{answer.text}</p>
        </div>
        <span className="qr-card__score" aria-label={t('quizResponses.scoreOf', { score: earned ?? '—', max: answer.points })}>
          {earned === null ? '—' : earned} / {answer.points}
        </span>
      </header>

      <div className="qr-card__chips">
        <span className={`qr-chip is-${shownResult}`}>
          <span aria-hidden="true">{RESULT_ICON[shownResult] || '–'}</span>
          {t(RESULT_KEY[shownResult] || RESULT_KEY.neutral)}
        </span>
        {override && (
          <span className="qr-badge">
            {t('quizResponses.overriddenBy', { name: override.byName || '—' })}
          </span>
        )}
      </div>

      {answer.kind === 'short'
        ? <ShortBody answer={answer} student={student} edit={edit} readOnly={readOnly} onEdit={onEdit} t={t} />
        : <ObjectiveBody answer={answer} t={t} />}

      {canOverride && answer.kind === 'objective' && !readOnly && (
        <div className="qr-override">
          <button
            type="button"
            className="btn btn-outline btn-sm"
            disabled={overrideBusy || answer.isCorrect === true}
            onClick={() => onOverride(answer, true)}
          >
            {t('quizResponses.markCorrect')}
          </button>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            disabled={overrideBusy || answer.isCorrect === false}
            onClick={() => onOverride(answer, false)}
          >
            {t('quizResponses.markIncorrect')}
          </button>
        </div>
      )}
    </li>
  );
};

export default AnswerCard;
