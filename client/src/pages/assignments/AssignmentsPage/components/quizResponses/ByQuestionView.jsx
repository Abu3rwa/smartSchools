import { useTranslation } from 'react-i18next';
import { HiOutlineSparkles } from 'react-icons/hi';
import AnswerCard from './AnswerCard';
import { answersByQuestion } from '../../utils/quizResponsesModel';

const STATUS_CLASS = {
  pending: 'gfr-tag--pending',
  suggested: 'gfr-tag--suggested',
  approved: 'gfr-tag--approved',
  stale: 'gfr-tag--stale',
  failed: 'gfr-tag--failed'
};

/**
 * One typed question at a time with every student's answer under it, so the
 * teacher can mark down the column. Edits live in the panel, so moving to the
 * next or previous question never loses what has not been saved yet.
 */
const ByQuestionView = ({
  model,
  students,
  edits,
  index,
  readyCount,
  busy,
  onIndex,
  onEdit,
  onApproveReady
}) => {
  const { t } = useTranslation(['assignments']);
  const groups = answersByQuestion(model, students);
  if (groups.length === 0) {
    return <p className="gfr-answer__value is-empty">{t('quizResponses.noTypedQuestions')}</p>;
  }
  const safeIndex = Math.min(index, groups.length - 1);
  const { question, rows } = groups[safeIndex];
  const waiting = rows.filter((row) => row.answer.earned === null).length;

  return (
    <section className="qr-byq" aria-label={t('quizResponses.byQuestionLabel')}>
      <header className="qr-byq__head">
        <div className="qr-byq__nav">
          <button type="button" className="btn btn-outline btn-sm" disabled={safeIndex === 0} onClick={() => onIndex(safeIndex - 1)}>
            {t('quizResponses.prevQuestion')}
          </button>
          <strong aria-live="polite">{t('quizResponses.questionOf', { n: safeIndex + 1, total: groups.length })}</strong>
          <button type="button" className="btn btn-outline btn-sm" disabled={safeIndex >= groups.length - 1} onClick={() => onIndex(safeIndex + 1)}>
            {t('quizResponses.nextQuestion')}
          </button>
        </div>
        <p className="qr-byq__text" dir="auto">{question.text}</p>
        {(question.modelAnswer || question.rubric) && (
          <details className="qr-reference">
            <summary>{t('assignments:googleForms.grading.reference')}</summary>
            {question.modelAnswer && <p dir="auto"><b>{t('quizResponses.expected')}:</b> {question.modelAnswer}</p>}
            {(question.acceptedAnswers || []).length > 0 && <p dir="auto"><b>{t('quizResponses.expected')}:</b> {question.acceptedAnswers.join(' | ')}</p>}
            {question.rubric && <p dir="auto">{question.rubric}</p>}
          </details>
        )}
        <p className="qr-byq__meta">{t('quizResponses.waitingOnQuestion', { n: waiting })}</p>
        <button type="button" className="btn btn-primary btn-sm" disabled={Boolean(busy) || readyCount === 0} onClick={onApproveReady}>
          <HiOutlineSparkles aria-hidden="true" />
          {busy === 'approveReady' ? t('assignments:googleForms.grading.approving') : t('quizResponses.approveReady', { n: readyCount })}
        </button>
      </header>

      <ol className="qr-cards">
        {rows.map(({ student, answer }) => (
          <li key={student.id} className="qr-byq__row">
            <p className="qr-byq__who">
              <strong dir="auto">{student.name || student.studentId}</strong>
              {STATUS_CLASS[student.status] && (
                <span className={`gfr-tag ${STATUS_CLASS[student.status]}`}>
                  {t(`assignments:googleForms.grading.status_${student.status}`)}
                </span>
              )}
            </p>
            <ol className="qr-cards">
              <AnswerCard answer={answer} student={student} edits={edits} onEdit={onEdit} />
            </ol>
          </li>
        ))}
      </ol>
    </section>
  );
};

export default ByQuestionView;
