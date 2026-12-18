import { clampPercent } from '../utils/cellDrawerPresentation';

/**
 * The latest score as a bar, with a vertical marker at the pass mark. The
 * marker carries its own "Met" text, so the pass mark never depends on colour.
 */
const ScoreBar = ({ percent, passMark, tone = 'not_started', label, markLabel }) => {
  const value = clampPercent(percent);
  const pass = clampPercent(passMark);
  if (value === null) return null;
  return (
    <div className="ae-scorebar">
      <div
        className={`ae-scorebar-track is-${tone}`}
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(value)}
        aria-valuetext={label}
      >
        <span className="ae-scorebar-fill" style={{ inlineSize: `${value}%` }} />
        {pass !== null && (
          <span className="ae-scorebar-mark" style={{ insetInlineStart: `${pass}%` }} aria-hidden="true" />
        )}
      </div>
      {pass !== null && (
        <span className="ae-scorebar-mark-label" style={{ insetInlineStart: `${pass}%` }}>
          {markLabel}
        </span>
      )}
    </div>
  );
};

export default ScoreBar;
