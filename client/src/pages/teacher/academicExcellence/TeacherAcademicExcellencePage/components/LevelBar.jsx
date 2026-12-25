import { percentOf } from '../../../../../utils/classLevel';

/** How the levels are spread, as one bar. The counts beside it say the same in words. */
const LevelBar = ({ parts, total, label, className = '' }) => (
  <div className={`ae-level-bar ${className}`} role="img" aria-label={label}>
    {parts.filter((part) => part.count > 0).map((part) => (
      <span key={part.labelKey} className={`tone-${part.tone}`} style={{ width: `${(part.count / total) * 100}%` }} title={`${percentOf(part.count, total)}%`} />
    ))}
  </div>
);

export default LevelBar;
