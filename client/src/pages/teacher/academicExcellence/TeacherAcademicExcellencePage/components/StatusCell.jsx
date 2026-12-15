import { memo } from 'react';
import {
  reportedBadges,
  reportedCellMarker,
  reportedLevelPresentation,
  reportedLevelValue,
  statusPresentation,
  supportOutcomeLabelKey
} from '../utils/unitResultsPresentation';

/**
 * One mastery cell. Memoized on primitives so filtering and sorting never
 * re-render the whole grid; the drawer opener is a stable callback.
 */
const StatusCell = ({
  level,
  almost = false,
  reported,
  support,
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
    : statusPresentation(level, { almost });
  const label = t(presentation.labelKey);
  const supportLabel = support ? t(supportOutcomeLabelKey(support.outcome)) : '';
  const badges = reportedMode ? reportedBadges(reported || {}) : [];
  const marker = reportedMode
    ? reportedCellMarker(reported || {}, { hasEvidence: level !== 'no_evidence' })
    : null;
  const markerLabel = marker && !badges.some((badge) => badge.tone === marker.tone) ? t(marker.labelKey) : '';
  const title = [label, ...badges.map((badge) => t(badge.labelKey)), markerLabel, reported?.overrideReason, supportLabel]
    .filter(Boolean)
    .join(' · ');
  const ariaLabel = [
    studentName,
    standardCode,
    label,
    ...badges.map((badge) => t(badge.labelKey)),
    markerLabel,
    supportLabel
  ].filter(Boolean).join(', ');
  const className = reportedMode
    ? `is-reported tone-${presentation.tone}`
    : `is-${presentation.className}`;
  const reportedValue = reportedMode ? reportedLevelValue(reported?.level) : null;
  const symbol = reportedMode
    ? (reportedValue === null ? '–' : String(reportedValue))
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
      className={`ae-cell ${className}${support ? ' is-in-support' : ''}`}
      onClick={() => onOpen(studentId, standardId)}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onOpen(studentId, standardId);
        }
      }}
    >
      <span className="ae-cell-inner">
        <span className="ae-cell-symbol" aria-hidden="true">
          {support && <span className="ae-cell-support" aria-hidden="true" />}
          {symbol}
        </span>
        {marker && (
          <span className={`ae-cell-caption is-${marker.tone}`} aria-hidden="true">
            {t(marker.shortKey || marker.labelKey)}
          </span>
        )}
      </span>
    </td>
  );
};

export default memo(StatusCell);
