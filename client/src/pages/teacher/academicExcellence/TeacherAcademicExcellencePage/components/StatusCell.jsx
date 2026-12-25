import { memo } from 'react';
import {
  currentCellCaption,
  exactReportedLevel,
  scoreAge,
  scoreCellDescription,
  scoreCellPresentation,
  reportedBadges,
  reportedBasisLines,
  reportedCellCaption,
  reportedCellMarker,
  reportedLevelPresentation,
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
  policy,
  latest = null,
  studentId,
  standardId,
  studentName,
  standardCode,
  rowIndex,
  colIndex,
  tabIndex,
  score,
  scoreDisplay,
  language = 'en',
  t,
  onOpen
}) => {
  const reportedMode = mode === 'reported';
  // New scoring: the 0-4 score, its age, and the fade when it is old.
  if (!reportedMode && score !== undefined) {
    const scorePresentation = scoreCellPresentation(score, { scoreDisplay });
    const description = scoreCellDescription(score, t, { scoreDisplay });
    const age = scoreAge(score);
    const supportText = support ? t(supportOutcomeLabelKey(support.outcome)) : '';
    const scoreTitle = [description, supportText].filter(Boolean).join(' · ');
    return (
      <td
        role="gridcell"
        aria-colindex={colIndex + 2}
        aria-label={[studentName, standardCode, description, supportText].filter(Boolean).join(', ')}
        title={scoreTitle}
        tabIndex={tabIndex}
        data-cell="true"
        data-student-id={studentId}
        data-standard-id={standardId}
        data-row={rowIndex}
        data-col={colIndex}
        className={`ae-cell is-score tone-${scorePresentation.tone}${scorePresentation.stale ? ' is-stale' : ''}${support ? ' is-in-support' : ''}`}
        onClick={() => onOpen(studentId, standardId)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            onOpen(studentId, standardId);
          }
        }}
      >
        <span className="ae-cell-inner">
          <span className="ae-cell-symbol ae-cell-score" aria-hidden="true">
            {support && <span className="ae-cell-support" aria-hidden="true" />}
            {scorePresentation.symbol}
          </span>
          {age?.shortKey && (
            <span className="ae-cell-caption is-age" aria-hidden="true">
              {t(age.shortKey, { count: age.count })}
            </span>
          )}
        </span>
      </td>
    );
  }
  const presentation = reportedMode
    ? reportedLevelPresentation(reported?.level, levelCount)
    : statusPresentation(level, { almost });
  const label = t(presentation.labelKey);
  const supportLabel = support ? t(supportOutcomeLabelKey(support.outcome)) : '';
  const badges = reportedMode ? reportedBadges(reported || {}) : [];
  const hasEvidence = level !== 'no_evidence';
  const marker = reportedMode ? reportedCellMarker(reported || {}, { hasEvidence }) : null;
  const markerLabel = marker && !badges.some((badge) => badge.tone === marker.tone) ? t(marker.labelKey) : '';
  const caption = reportedMode ? reportedCellCaption(reported || {}, { hasEvidence }) : null;
  const basisLines = reportedMode ? reportedBasisLines(reported || {}, t, language) : [];
  const symbol = reportedMode ? exactReportedLevel(reported, policy) : presentation.symbol;
  const latestText = reportedMode ? '' : currentCellCaption(latest);
  const exactLevel = reportedMode && symbol !== '–' ? symbol : '';
  const title = [label, exactLevel, latestText, ...badges.map((badge) => t(badge.labelKey)), markerLabel, ...basisLines, reported?.overrideReason, supportLabel]
    .filter(Boolean)
    .join(' · ');
  const ariaLabel = [
    studentName,
    standardCode,
    label,
    exactLevel,
    latestText,
    ...badges.map((badge) => t(badge.labelKey)),
    markerLabel,
    ...basisLines,
    supportLabel
  ].filter(Boolean).join(', ');
  const className = reportedMode
    ? `is-reported tone-${presentation.tone}`
    : `is-${presentation.className}`;

  return (
    <td
      role="gridcell"
      aria-colindex={colIndex + 2}
      aria-label={ariaLabel}
      title={title}
      tabIndex={tabIndex}
      data-cell="true"
      data-student-id={studentId}
      data-standard-id={standardId}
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
        {latestText && (
          <span className="ae-cell-caption is-percent" aria-hidden="true"><bdi dir="ltr">{latestText}</bdi></span>
        )}
        {caption && (
          <span className={`ae-cell-caption is-${caption.tone}`} aria-hidden="true">
            {caption.labelKey ? t(caption.labelKey) : <bdi dir="ltr">{caption.percent}%</bdi>}
          </span>
        )}
      </span>
    </td>
  );
};

export default memo(StatusCell);
