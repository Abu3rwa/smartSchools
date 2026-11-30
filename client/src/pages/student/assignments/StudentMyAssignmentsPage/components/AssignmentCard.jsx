import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  HiOutlineChevronRight,
  HiOutlineExternalLink,
  HiOutlineBookOpen,
  HiOutlineCalendar,
  HiOutlineStar,
} from 'react-icons/hi';
import { formatDueDate } from '../utils/studentMyAssignmentsPresentation';
import { deriveStudentAssignmentCard } from '../utils/studentAssignmentProgress';
import { formatRelativeTime } from '../../../../../utils/relativeTime';
import AssessmentKindBadge from '../../../../../components/shared/AssessmentKindBadge';
import { buildAssessmentExpectation } from '../../../../../utils/assessmentExpectation';

const DUE_SOON_MS = 48 * 60 * 60 * 1000;
const DUE_SOON_STATES = new Set(['not_started', 'upcoming', 'in_progress']);

const isDueSoon = (assignment, state) => {
  if (!DUE_SOON_STATES.has(String(state || ''))) return false;
  const due = new Date(assignment?.dueDate || 0).getTime();
  if (Number.isNaN(due)) return false;
  const remaining = due - Date.now();
  return remaining >= 0 && remaining <= DUE_SOON_MS;
};

const AssignmentAction = ({ card, label, isExternal }) => {
  if (!card.actionKey) return null;
  if (isExternal) {
    return (
      <a
        className="btn btn-primary btn-sm"
        href={card.destination}
        target="_blank"
        rel="noopener noreferrer"
      >
        {label}
        <HiOutlineExternalLink size={16} aria-hidden="true" />
      </a>
    );
  }
  return (
    <Link to={card.destination} className="btn btn-primary btn-sm">
      {label}
      <HiOutlineChevronRight size={16} aria-hidden="true" />
    </Link>
  );
};

const AssignmentCard = ({ assignment, locale = 'en-GB', categories = {} }) => {
  const { t } = useTranslation(['assignments']);
  const card = deriveStudentAssignmentCard(assignment);
  const statusLabel = card.statusKey
    ? t(card.statusKey, { defaultValue: t('student.status.not_started') })
    : t('student.status.not_started');
  const actionLabel = card.actionKey ? t(card.actionKey) : '';
  const dueDate = formatDueDate(assignment?.dueDate, locale);
  const syncText = card.sync
    ? t(card.sync.key, {
        time: card.sync.time ? formatRelativeTime(card.sync.time, locale) : '',
        defaultValue: '',
      })
    : '';
  const showProgress =
    Number.isFinite(card.progressPercent) &&
    card.state !== 'not_started' &&
    card.state !== 'excused';
  const assessmentKind = assignment?.assessmentKind || null;
  const isWriting = assessmentKind === 'writing';
  // Writing keeps its category and marks visible but its feedback lives in its
  // own workspace, so the assessment expectation line is not shown for it.
  const expectation = assessmentKind && !isWriting
    ? buildAssessmentExpectation(assignment, t, locale)
    : [];
  const categoryKey = String(assignment?.gradebookCategory || '').toLowerCase();
  const categoryMeta = categoryKey ? categories[categoryKey] || null : null;
  const categoryFallback = categoryKey
    ? categoryKey.replace(/_/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())
    : '';
  const categoryText = categoryKey
    ? (String(locale).startsWith('ar') && categoryMeta?.labelAr
        ? categoryMeta.labelAr
        : categoryMeta?.label || categoryFallback)
    : '';
  const marks = Number(assignment?.gradebookMarks);
  const showMarks = Number.isFinite(marks) && marks > 0;
  const dueSoon = isDueSoon(assignment, card.state);
  const accentStyle = categoryMeta?.color
    ? { '--category-color': categoryMeta.color }
    : undefined;

  return (
    <article className="assignment-card" style={accentStyle}>
      <div className="card-main">
        <div className="card-top-row">
          {categoryText ? (
            <span className="card-category">{categoryText}</span>
          ) : (
            <span className="card-type">
              {assignment?.assignmentType?.name || t('student.card.assignment')}
            </span>
          )}
          {assessmentKind ? <AssessmentKindBadge kind={assessmentKind} /> : null}
          <span
            className={`status-pill state-${card.state || 'unknown'}${
              dueSoon ? ' is-due-soon' : ''
            }`}
          >
            {statusLabel}
          </span>
        </div>
        <h3 className="card-title">
          {assignment?.title || t('student.card.untitled')}
        </h3>
        <div className="card-meta">
          {assignment?.subject?.name ? (
            <span className="card-meta-item">
              <HiOutlineBookOpen size={13} aria-hidden="true" />
              {t('student.card.subject', { name: assignment.subject.name })}
            </span>
          ) : null}
          <span className="card-meta-item">
            <HiOutlineCalendar size={13} aria-hidden="true" />
            {dueDate ? t('student.card.due', { date: dueDate }) : t('due.noDueDate')}
          </span>
          {showMarks ? (
            <span className="card-meta-item">
              <HiOutlineStar size={13} aria-hidden="true" />
              {t('student.card.marks', { value: marks })}
            </span>
          ) : null}
        </div>
        {expectation.length ? (
          <p className="card-expectation">{expectation.join(' · ')}</p>
        ) : null}
        {syncText ? <p className="card-sync">{syncText}</p> : null}
        {showProgress ? (
          <div
            className="card-progress"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={card.progressPercent}
            aria-label={t('student.card.progress', { percent: card.progressPercent })}
          >
            <span style={{ width: `${card.progressPercent}%` }} />
          </div>
        ) : null}
      </div>
      <div className="card-footer">
        {card.actionKey ? (
          <AssignmentAction
            card={card}
            label={actionLabel}
            isExternal={card.actionType === 'external'}
          />
        ) : (
          <span className="card-no-action">{statusLabel}</span>
        )}
      </div>
    </article>
  );
};

export default AssignmentCard;
