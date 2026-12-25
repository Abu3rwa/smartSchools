import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { HiOutlineExternalLink, HiOutlineLockClosed } from 'react-icons/hi';
import useWorkText from './useWorkText';
import './studentPortal.css';

export const ProgressBar = ({ percent, label }) => (
  <div className="sp-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-label={label}>
    <span style={{ inlineSize: `${percent}%` }} />
  </div>
);

export const WorkAction = ({ row, className = 'sp-button' }) => {
  const { t } = useTranslation('assignments');
  if (!row.action) return null;
  const { key, to, external } = row.action;
  const label = t(key);
  const props = { className, 'aria-label': `${label}: ${row.title}` };
  if (external) {
    return (
      <a {...props} href={to} target="_blank" rel="noopener noreferrer">
        {label}
        <HiOutlineExternalLink size={16} aria-hidden="true" />
      </a>
    );
  }
  return <Link {...props} to={to}>{label}</Link>;
};

/** One piece of work. `details` holds what only the full list shows. */
const WorkRow = ({ row, type, color, details = null, badge = null }) => {
  const { t, due, note } = useWorkText();
  const noteText = row.lock ? t('work.locked') : note(row);

  return (
    <li className={`sp-row${row.done ? ' is-done' : ''}`}>
      <div className="sp-row-main">
        <div className="sp-row-top">
          <span className="sp-row-type">
            {color ? <i style={{ background: color }} aria-hidden="true" /> : null}
            {type}
          </span>
          {row.due ? <span className={row.due.key === 'was' ? 'sp-row-late' : ''}>{due(row)}</span> : null}
          {badge}
        </div>
        <h3 className="sp-row-title" dir="auto">{row.title || t('student.card.untitled')}</h3>
        {details}
        {row.lock ? (
          <p className="sp-row-lock">
            <HiOutlineLockClosed size={16} aria-hidden="true" />
            <span>
              {row.lock.canOpen ? t('work.finishFirst', { title: row.lock.title }) : t('work.askTeacher')}
              {row.lock.canOpen && row.lock.total
                ? ` · ${t('work.progress.done', { part: row.lock.done, whole: row.lock.total })}`
                : null}
            </span>
          </p>
        ) : null}
      </div>
      <div className="sp-row-progress">
        <span>{noteText}</span>
        {!row.lock && row.progress.percent !== null
          ? <ProgressBar percent={row.progress.percent} label={noteText} />
          : null}
      </div>
      <div className="sp-row-action">
        <WorkAction row={row} className={`sp-button${row.done ? ' sp-button--quiet' : ''}`} />
      </div>
    </li>
  );
};

export default WorkRow;
