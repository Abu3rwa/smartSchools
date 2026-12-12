import { useState } from 'react';

const SCORES = [0, 1, 2, 3, 4];

/**
 * The teacher's own quick score for one student × standard. Teaching-status
 * evidence by default; the year-level box is an explicit opt-in per check.
 */
const TeacherCheckControl = ({ currentScore = null, initialCountsYear = false, busy = false, t, onSave }) => {
  const [score, setScore] = useState(Number.isInteger(currentScore) ? currentScore : null);
  const [countsYear, setCountsYear] = useState(Boolean(initialCountsYear));

  const save = () => {
    if (score === null || busy) return;
    onSave?.({ score, countsYear });
  };

  return (
    <section className="ae-drawer-section" data-testid="ae-teacher-check">
      <h3>{t('responses.teacherCheck.title')}</h3>
      <p className="ae-drawer-muted">{t('responses.teacherCheck.hint')}</p>
      <div
        className="ae-check-scores"
        role="group"
        aria-label={t('responses.teacherCheck.scoreLabel')}
      >
        {SCORES.map((value) => (
          <button
            key={value}
            type="button"
            className={`ae-check-score${score === value ? ' is-active' : ''}`}
            aria-pressed={score === value}
            disabled={busy}
            onClick={() => setScore(value)}
          >
            {value}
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
      <div className="ae-drawer-actions">
        <button
          type="button"
          className="teacher-ae-btn primary"
          onClick={save}
          disabled={score === null || busy}
        >
          {busy ? t('responses.teacherCheck.saving') : t('responses.teacherCheck.save')}
        </button>
      </div>
      {Number.isInteger(currentScore) && (
        <p className="ae-drawer-muted">
          {t('responses.teacherCheck.current', { score: currentScore })}
        </p>
      )}
    </section>
  );
};

export default TeacherCheckControl;
