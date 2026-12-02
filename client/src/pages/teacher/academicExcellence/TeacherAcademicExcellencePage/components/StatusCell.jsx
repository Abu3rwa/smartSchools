import { memo } from 'react';
import {
  levelPresentation,
  reportedBadges,
  reportedLevelPresentation
} from '../utils/unitResultsPresentation';

/**
 * One mastery cell. Memoized on primitives so filtering and sorting never
 * re-render the whole grid; the drawer opener is a stable callback.
 */
const StatusCell = ({
  level,
  reported,
  mode,
  levelCount,
  studentId,
  standardId,
  studentName,
  standardCode,
  rowIndex,
  colIndex,
  tabIndex,
  t,
  onOpen
}) => {
  const reportedMode = mode === 'reported';
  const presentation = reportedMode
    ? reportedLevelPresentation(reported?.level, levelCount)
    : levelPresentation(level);
  const label = t(presentation.labelKey);
  const badges = reportedMode ? reportedBadges(reported || {}) : [];
  const title = [label, ...badges.map((badge) => t(badge.labelKey)), reported?.overrideReason]
    .filter(Boolean)
    .join(' · ');
  const ariaLabel = [studentName, standardCode, label].filter(Boolean).join(', ');
  const className = reportedMode
    ? `is-reported tone-${presentation.tone}`
    : `is-${presentation.className}`;
  const symbol = reportedMode
    ? (Number.isFinite(Number(reported?.level)) ? String(reported.level) : '–')
    : presentation.symbol;

  return (
    <td
      role="gridcell"
      aria-colindex={colIndex + 2}
      aria-label={ariaLabel}
      title={title}
      tabIndex={tabIndex}
      data-cell="true"
      data-row={rowIndex}
      data-col={colIndex}
      className={`ae-cell ${className}`}
      onClick={() => onOpen(studentId, standardId)}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onOpen(studentId, standardId);
        }
      }}
    >
      <span className="ae-cell-symbol" aria-hidden="true">{symbol}</span>
      {badges.length > 0 && (
        <span className="ae-cell-badges" aria-hidden="true">
          {badges.map((badge) => (
            <span key={badge.tone} className={`ae-cell-badge ${badge.tone}`} />
          ))}
        </span>
      )}
    </td>
  );
};

export default memo(StatusCell);
