import { useTranslation } from 'react-i18next';
import { HiOutlineCheck, HiOutlineChevronDown, HiOutlineSparkles } from 'react-icons/hi';
import AnswerCard from './AnswerCard';
import {
  canApproveStudent,
  dotTone,
  previewTotals,
  shortAnswersOf
} from '../../utils/quizResponsesModel';

const DOT_ICON = { correct: '✓', incorrect: '✕', partial: '◐', empty: '–' };
const STATUS_CLASS = {
  pending: 'gfr-tag--pending',
  suggested: 'gfr-tag--suggested',
  approved: 'gfr-tag--approved',
  stale: 'gfr-tag--stale',
  failed: 'gfr-tag--failed'
};

const initials = (name = '') => {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  return parts.length === 0 ? '?' : parts.slice(0, 2).map((part) => part.charAt(0)).join('').toUpperCase();
};

const formatDateTime = (value) => {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString();
};

const fmt = (value) => (value === null || value === undefined ? '—' : value);

/**
 * One student: a summary row (badges, score, status) that opens their marked
 * paper. Inside: numbered dots to jump to a question, every answer in order,
 * and a sticky footer with the running total and the grade / approve buttons.
 */
const StudentResponseCard = ({
  student,
  model,
  edits,
  expanded,
  busy,
  canOverride,
  overrideBusy,
  hasPrev,
  hasNext,
  onToggle,
  onEdit,
  onGrade,
  onApprove,
  onOverride,
  onMove
}) => {
  const { t } = useTranslation(['assignments']);
  const short = shortAnswersOf(student);
  const hasShort = short.length > 0;
  const totals = previewTotals(student, edits, model.header.maxMarks);
  const approveOk = canApproveStudent(student, edits);
  const approved = student.status === 'approved';
  const submittedAt = formatDateTime(student.submittedAt);
  const stale = student.status === 'stale';

  const jumpTo = (answer) => {
    const node = document.getElementById(`qr-${student.id}-${answer.id}`);
    node?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    node?.focus({ preventScroll: true });
  };

  const scoreBadge = totals.total.earned === null
    ? null
    : `${fmt(totals.total.earned)} / ${totals.total.possible}`;
  const pendingShort = short.filter((answer) => answer.earned === null).length;

  return (
    <article className={`gfr-response qr-student${expanded ? ' is-open' : ''}`}>
      <button
        type="button"
        className="gfr-response__summary"
        aria-expanded={expanded}
        onClick={onToggle}
      >
        <span className="gfr-response__avatar" aria-hidden="true">{initials(student.name)}</span>
        <span className="gfr-response__who">
          <strong dir="auto">{student.name || student.studentId || '?'}</strong>
          {student.studentId && <span>{student.studentId}</span>}
        </span>
        <span className="gfr-response__tags">
          {student.late && <span className="gfr-tag gfr-tag--late">{t('assignments:googleForms.lateBadge')}</span>}
          {scoreBadge ? (
            <span className="gfr-tag gfr-tag--score" title={t('quizResponses.scoreTitle')}>{scoreBadge}</span>
          ) : (
            <span className="gfr-tag gfr-tag--review">{t('quizResponses.scoreWaiting')}</span>
          )}
          {pendingShort > 0 && (
            <span className="gfr-tag gfr-tag--pending">
              {t('quizResponses.pendingCount', { n: pendingShort })}
            </span>
          )}
          {hasShort && STATUS_CLASS[student.status] && (
            <span className={`gfr-tag ${STATUS_CLASS[student.status]}`}>
              <span aria-hidden="true">{student.status === 'approved' ? '✓ ' : (student.status === 'failed' || student.status === 'stale' ? '! ' : '')}</span>
              {t(`assignments:googleForms.grading.status_${student.status}`)}
            </span>
          )}
        </span>
        {submittedAt && (
          <time className="gfr-response__time" dateTime={student.submittedAt} title={t('assignments:googleForms.submittedAt')}>
            {submittedAt}
          </time>
        )}
        <span className="gfr-response__expand">
          <span className="gfr-response__expand-label">
            {expanded ? t('assignments:googleForms.hideAnswers') : t('assignments:googleForms.viewAnswers')}
          </span>
          <span className={`gfr-response__chevron${expanded ? ' is-open' : ''}`} aria-hidden="true">
            <HiOutlineChevronDown />
          </span>
        </span>
      </button>

      {expanded && (
        <div className="gfr-response__details qr-paper">
          <nav className="qr-dots" aria-label={t('quizResponses.dotsLabel')}>
            {student.answers.map((answer) => {
              const tone = dotTone(answer);
              const state = t(`quizResponses.result.${answer.result === 'not_answered' ? 'notAnswered' : answer.result}`);
              return (
                <button
                  key={answer.id}
                  type="button"
                  className={`qr-dot is-${tone}`}
                  onClick={() => jumpTo(answer)}
                  aria-label={t('quizResponses.dotAria', { n: answer.number, state })}
                  title={`${answer.number}. ${state}`}
                >
                  <span aria-hidden="true">{answer.number}</span>
                  <span className="qr-dot__icon" aria-hidden="true">{DOT_ICON[tone]}</span>
                </button>
              );
            })}
          </nav>

          {student.answers.length === 0 ? (
            <p className="gfr-answer__value is-empty">{t('assignments:googleForms.notAnswered')}</p>
          ) : (
            <ol className="qr-cards">
              {student.answers.map((answer) => (
                <AnswerCard
                  key={answer.id}
                  answer={answer}
                  student={student}
                  edits={edits}
                  onEdit={onEdit}
                  canOverride={canOverride}
                  overrideBusy={overrideBusy}
                  onOverride={(target, isCorrect) => onOverride(student, target, isCorrect)}
                />
              ))}
            </ol>
          )}

          <footer className="qr-foot">
            <div className="qr-foot__total" aria-live="polite">
              <span>{t('quizResponses.runningTotal')}</span>
              <strong>{fmt(totals.total.earned)} / {totals.total.possible}</strong>
              {totals.scaled.score !== null && (
                <span className="qr-foot__scaled">
                  {t('assignments:googleForms.grading.scaled')}: {totals.scaled.score} / {totals.scaled.maxMarks}
                </span>
              )}
            </div>
            <div className="qr-foot__actions">
              {hasShort && !approved && (
                <button type="button" className="btn btn-outline btn-sm" disabled={Boolean(busy)} onClick={() => onGrade(student, { regrade: stale })}>
                  <HiOutlineSparkles aria-hidden="true" />
                  {busy === 'grade'
                    ? t('assignments:googleForms.grading.grading')
                    : (stale ? t('assignments:googleForms.grading.regrade') : t('assignments:googleForms.grading.gradeWithAi'))}
                </button>
              )}
              {hasShort && (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={Boolean(busy) || !approveOk}
                  title={approveOk ? undefined : t('assignments:googleForms.grading.approveDisabled')}
                  onClick={() => onApprove(student)}
                >
                  <HiOutlineCheck aria-hidden="true" />
                  {busy === 'approve'
                    ? t('assignments:googleForms.grading.approving')
                    : (approved ? t('assignments:googleForms.grading.updateApproval') : t('assignments:googleForms.grading.approve'))}
                </button>
              )}
              <span className="qr-foot__nav">
                <button type="button" className="btn btn-outline btn-sm" disabled={!hasPrev} onClick={() => onMove(student, -1)}>
                  {t('quizResponses.prevStudent')}
                </button>
                <button type="button" className="btn btn-outline btn-sm" disabled={!hasNext} onClick={() => onMove(student, 1)}>
                  {t('quizResponses.nextStudent')}
                </button>
              </span>
            </div>
          </footer>
        </div>
      )}
    </article>
  );
};

export default StudentResponseCard;
