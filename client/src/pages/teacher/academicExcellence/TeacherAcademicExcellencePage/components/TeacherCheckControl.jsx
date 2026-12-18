import { useState } from 'react';

// The school's own level names, so the 0–4 scale reads like the report card.
const SCORE_LEVELS = [
  { value: 0, labelKey: 'unitResults.levels.noEvidence' },
  { value: 1, labelKey: 'unitResults.reportedLevels.beginning' },
  { value: 2, labelKey: 'unitResults.reportedLevels.developing' },
  { value: 3, labelKey: 'unitResults.reportedLevels.meets' },
  { value: 4, labelKey: 'unitResults.reportedLevels.exceeds' }
];

/**
 * The teacher's own quick score for one student × standard. Teaching-status
 * evidence by default; the year-level box is an explicit opt-in per check.
 * Nothing is chosen until the teacher picks a score, so Save stays off.
 */
const TeacherCheckControl = ({
  currentScore = null,
  currentDate = '',
  initialCountsYear = false,
  busy = false,
  t,
  onSave
}) => {
  const [score, setScore] = useState(null);
  const [countsYear, setCountsYear] = useState(Boolean(initialCountsYear));

  const save = () => {
    if (score === null || busy) return;
    onSave?.({ score, countsYear });
  };

  return (
    <section className="ae-drawer-section ae-check" data-testid="ae-teacher-check">
      <h3>{t('responses.teacherCheck.title')}</h3>
      <div
        className="ae-check-scale"
        role="group"
        aria-label={t('responses.teacherCheck.scoreLabel')}
      >
        {SCORE_LEVELS.map(({ value, labelKey }) => (
          <button
            key={value}
            type="button"
            className={`ae-check-option${score === value ? ' is-active' : ''}`}
            aria-pressed={score === value}
            disabled={busy}
            onClick={() => setScore(value)}
          >
            <span className="ae-check-number">{value}</span>
            <span className="ae-check-name">{t(labelKey)}</span>
          </button>
        ))}
      </div>
      <label className="ae-check-year">
        <input
          type="checkbox"
          checked={countsYear}
          disabled={busy}
          onChange={(event) => setCountsYear(event.target.checked)}
        />
        <span>{t('responses.teacherCheck.countsYear')}</span>
      </label>
      <p className="ae-drawer-muted">{t('responses.teacherCheck.countsYearHint')}</p>
      <div className="ae-check-footer">
        {Number.isInteger(currentScore) ? (
          <p className="ae-drawer-muted">
            {t('responses.teacherCheck.current', { score: currentScore, date: currentDate })}
          </p>
        ) : <span />}
        <button
          type="button"
          className="teacher-ae-btn-primary"
          onClick={save}
          disabled={score === null || busy}
          aria-label={t('responses.teacherCheck.save')}
        >
          {busy ? t('responses.teacherCheck.saving') : t('responses.teacherCheck.save')}
        </button>
      </div>
    </section>
  );
};

export default TeacherCheckControl;
