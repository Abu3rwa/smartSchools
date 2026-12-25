import { memo } from 'react';
import {
  currentCellCaption,
  currentCellText,
  currentLevelOf,
  exactReportedLevel,
  isAlmostThere,
  reportedBadges,
  reportedBasisLines,
  reportedCellCaption,
  reportedCellMarker,
  reportedCellPercent,
  reportedLevelPresentation,
  scoreCellDescription,
  scoreCellPresentation,
  statusPresentation,
  supportOutcomeLabelKey
} from '../utils/unitResultsPresentation';
import { needWordKey, practiceOf, practiceSentence } from '../utils/skillpathPractice';

/**
 * One cell: the score, and beside it the percent or the status in one word. The
 * rest is in its tooltip and in the panel it opens. Memoized so filtering and sorting never
 * re-render the whole grid; the drawer opener is a stable callback.
 */
const StatusCell = ({
  cell,
  support,
  mode,
  levelCount,
  policy,
  developingPercent,
  teaching = false,
  scoreDisplay,
  strandStart = false,
  studentId,
  standardId,
  studentName,
  standardCode,
  rowIndex,
  colIndex,
  tabIndex,
  language = 'en',
  t,
  onOpen
}) => {
  const reportedMode = mode === 'reported';
  const supportLabel = support ? t(supportOutcomeLabelKey(support.outcome)) : '';
  const scored = !reportedMode && teaching;
  const cellProps = (className, details) => ({
    role: 'gridcell',
    'aria-colindex': colIndex + 2,
    'aria-label': [studentName, standardCode, ...details, supportLabel].filter(Boolean).join(', '),
    title: [...details, supportLabel].filter(Boolean).join(' · '),
    tabIndex,
    'data-cell': 'true',
    'data-student-id': studentId,
    'data-standard-id': standardId,
    'data-row': rowIndex,
    'data-col': colIndex,
    className: `ae-cell ${className}${support ? ' is-in-support' : ''}${strandStart ? ' is-strand-start' : ''}`,
    onClick: () => onOpen(studentId, standardId),
    onKeyDown: (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        onOpen(studentId, standardId);
      }
    }
  });
  const supportDot = support && <span className="ae-cell-support" aria-hidden="true" />;

  if (mode === 'practice') {
    const practice = practiceOf(cell);
    const wordKey = needWordKey(cell, developingPercent);
    const details = [practiceSentence(practice, t), wordKey ? t('unitResults.practice.need', { status: t(wordKey) }) : ''];
    return (
      <td {...cellProps(practice.answered > 0 ? '' : 'tone-none', details)}>
        <span className="ae-cell-inner" aria-hidden="true">
          {supportDot}
          {practice.answered === 0 && <span className="ae-cell-value">–</span>}
          {practice.percent !== null && <bdi className="ae-cell-value" dir="ltr">{practice.percent}%</bdi>}
          {practice.percent !== null && <span className="ae-cell-note">· {practice.answered}</span>}
          {practice.percent === null && practice.answered > 0 && (
            <span className="ae-cell-note">{t('unitResults.practice.done', { count: practice.answered })}</span>
          )}
          {wordKey && <span className="ae-need">!</span>}
        </span>
      </td>
    );
  }

  if (!reportedMode) {
    const almost = isAlmostThere(cell, developingPercent);
    const { value, wordKey } = currentCellText(cell, { almost });
    const score = cell?.teachingStatus?.view ?? null;
    const look = scored ? scoreCellPresentation(score, { scoreDisplay }) : statusPresentation(currentLevelOf(cell), { almost });
    const details = scored
      ? [scoreCellDescription(score, t, { scoreDisplay })]
      : [t(look.labelKey), currentCellCaption(cell?.latest)];
    return (
      <td {...cellProps(scored ? `tone-${look.tone}${look.stale ? ' is-stale' : ''}` : `is-${look.className}`, details)}>
        <span className="ae-cell-inner" aria-hidden="true">
          {supportDot}
          {value && <bdi className="ae-cell-value" dir="ltr">{value}</bdi>}
          {wordKey && <span className="ae-cell-note">{t(wordKey)}</span>}
        </span>
      </td>
    );
  }

  const reported = cell?.reported || {};
  const hasEvidence = currentLevelOf(cell) !== 'no_evidence';
  const look = reportedLevelPresentation(reported.level, levelCount);
  const level = exactReportedLevel(reported, policy);
  const percent = reportedCellPercent(reported);
  const badges = reportedBadges(reported);
  const marker = reportedCellMarker(reported, { hasEvidence });
  const caption = reportedCellCaption(reported, { hasEvidence });
  const details = [
    t(look.labelKey),
    level === '–' ? '' : level,
    ...badges.map((badge) => t(badge.labelKey)),
    marker && !badges.some((badge) => badge.tone === marker.tone) ? t(marker.labelKey) : '',
    ...reportedBasisLines(reported, t, language),
    reported.overrideReason
  ];
  return (
    <td {...cellProps(`tone-${look.tone}`, details)}>
      <span className="ae-cell-inner" aria-hidden="true">
        {supportDot}
        <bdi className="ae-cell-value" dir="ltr">{level}</bdi>
        {percent && <bdi className="ae-cell-note" dir="ltr">{percent}</bdi>}
        {caption?.labelKey && <span className={`ae-cell-mark is-${caption.tone}`}>{t(caption.labelKey)}</span>}
      </span>
    </td>
  );
};

export default memo(StatusCell);
