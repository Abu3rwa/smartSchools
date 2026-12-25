import {
  currentCellCaption,
  exactReportedLevel,
  isAlmostThere,
  reportedBasisLines,
  reportedCellCaption,
  reportedCellMarker,
  reportedLevelPresentation,
  scoreAge,
  scoreCellDescription,
  scoreCellPresentation,
  statusPresentation,
  supportOutcomeLabelKey,
  tallySentence
} from '../utils/unitResultsPresentation';
import { needWordKey, practiceOf, practiceSentence } from '../utils/skillpathPractice';

/**
 * Phone layout: one card per student with a chip per visible standard. The
 * chips open the same drawer as grid cells, so a narrow screen loses no tool.
 */
const MasteryCardList = ({
  rows,
  standards,
  mode,
  levelCount,
  policy,
  developingPercent,
  teachingStatus = null,
  language = 'en',
  t,
  onOpenCell,
  onOpenStudent
}) => (
  <div className="ae-cards">
    {rows.map((row) => (
      <article key={row.student.id} className="ae-student-card">
        <header className="ae-student-card-head">
          {onOpenStudent && row.notYet > 0 ? (
            <button
              type="button"
              className="ae-student-card-name ae-text-btn"
              title={t('unitResults.grid.openStudent', { name: row.student.name })}
              onClick={() => onOpenStudent(String(row.student.id))}
            >
              {row.student.name}
            </button>
          ) : (
            <strong className="ae-student-card-name" title={row.student.name || row.student.id}>
              {row.student.name || row.student.id}
            </strong>
          )}
          <span className="ae-student-card-met">
            {tallySentence(row.tally, mode, t)}
          </span>
        </header>

        {(row.student.flags?.absences > 0 || row.student.flags?.hasSupportCase) && (
          <div className="ae-flags">
            {row.student.flags?.absences > 0 && (
              <span className="ae-flag">{t('unitResults.flags.absencesShort')} {row.student.flags.absences}</span>
            )}
            {row.student.flags?.hasSupportCase && (
              <span className="ae-flag support">{t('unitResults.flags.supportShort')}</span>
            )}
          </div>
        )}

        <div className="ae-card-chips">
          {standards.map((standard, index) => {
            const cell = row.cells[index] || null;
            const support = row.support?.[index] || null;
            const supportLabel = support ? t(supportOutcomeLabelKey(support.outcome)) : '';
            if (mode === 'practice') {
              const practice = practiceOf(cell);
              const wordKey = needWordKey(cell, developingPercent);
              const details = [
                practiceSentence(practice, t),
                wordKey ? t('unitResults.practice.need', { status: t(wordKey) }) : '',
                supportLabel
              ].filter(Boolean);
              return (
                <button
                  key={standard.id}
                  type="button"
                  className={`ae-chip${practice.answered > 0 ? '' : ' tone-none'}${support ? ' is-in-support' : ''}`}
                  data-student-id={row.student.id}
                  data-standard-id={standard.id}
                  title={`${standard.code || standard.name} — ${details.join(' · ')}`}
                  aria-label={[row.student.name || row.student.id, standard.code || standard.name, ...details].join(', ')}
                  onClick={() => onOpenCell(row.student.id, standard.id)}
                >
                  {support && <span className="ae-chip-support" aria-hidden="true" />}
                  <span className="ae-chip-code">{standard.code || standard.name}</span>
                  {practice.percent !== null && <bdi className="ae-chip-symbol" dir="ltr" aria-hidden="true">{practice.percent}%</bdi>}
                  <span className="ae-chip-marker" aria-hidden="true">
                    {practice.answered > 0 ? t('unitResults.practice.done', { count: practice.answered }) : '–'}
                  </span>
                  {wordKey && <span className="ae-need" aria-hidden="true">!</span>}
                </button>
              );
            }
            const reportedMode = mode === 'reported';
            if (!reportedMode && teachingStatus?.enabled === true) {
              const score = cell?.teachingStatus?.view ?? null;
              const scorePresentation = scoreCellPresentation(score, { scoreDisplay: teachingStatus.scoreDisplay });
              const description = scoreCellDescription(score, t, { scoreDisplay: teachingStatus.scoreDisplay });
              const age = scoreAge(score);
              return (
                <button
                  key={standard.id}
                  type="button"
                  className={`ae-chip tone-${scorePresentation.tone}${scorePresentation.stale ? ' is-stale' : ''}${support ? ' is-in-support' : ''}`}
                  data-student-id={row.student.id}
                  data-standard-id={standard.id}
                  title={`${standard.code || standard.name} — ${description}${supportLabel ? ` · ${supportLabel}` : ''}`}
                  aria-label={`${row.student.name || row.student.id}, ${standard.code || standard.name}, ${description}${supportLabel ? `, ${supportLabel}` : ''}`}
                  onClick={() => onOpenCell(row.student.id, standard.id)}
                >
                  {support && <span className="ae-chip-support" aria-hidden="true" />}
                  <span className="ae-chip-code">{standard.code || standard.name}</span>
                  <span className="ae-chip-symbol" aria-hidden="true">{scorePresentation.symbol}</span>
                  {age?.shortKey && (
                    <span className="ae-chip-marker is-age" aria-hidden="true">{t(age.shortKey, { count: age.count })}</span>
                  )}
                </button>
              );
            }
            const presentation = reportedMode
              ? reportedLevelPresentation(cell?.reported?.level, levelCount)
              : statusPresentation(cell?.level || 'no_evidence', { almost: isAlmostThere(cell, developingPercent) });
            const label = t(presentation.labelKey);
            const symbol = reportedMode ? exactReportedLevel(cell?.reported, policy) : presentation.symbol;
            const latestText = reportedMode ? '' : currentCellCaption(cell?.latest);
            const className = reportedMode ? `tone-${presentation.tone}` : `is-${presentation.className}`;
            const hasEvidence = Boolean(cell) && cell.level !== 'no_evidence';
            const marker = reportedMode
              ? reportedCellMarker(cell?.reported || {}, { hasEvidence })
              : null;
            const markerLabel = marker ? t(marker.shortKey || marker.labelKey) : '';
            const caption = reportedMode ? reportedCellCaption(cell?.reported || {}, { hasEvidence }) : null;
            const detail = [
              label,
              reportedMode && symbol !== '–' ? symbol : latestText,
              markerLabel,
              ...(reportedMode ? reportedBasisLines(cell?.reported || {}, t, language) : []),
              supportLabel
            ].filter(Boolean);
            return (
              <button
                key={standard.id}
                type="button"
                className={`ae-chip ${className}${support ? ' is-in-support' : ''}`}
                data-student-id={row.student.id}
                data-standard-id={standard.id}
                title={`${standard.code || standard.name} — ${detail.join(' · ')}`}
                aria-label={[row.student.name || row.student.id, standard.code || standard.name, ...detail].join(', ')}
                onClick={() => onOpenCell(row.student.id, standard.id)}
              >
                {support && <span className="ae-chip-support" aria-hidden="true" />}
                <span className="ae-chip-code">{standard.code || standard.name}</span>
                <span className="ae-chip-symbol" aria-hidden="true">{symbol}</span>
                {latestText && (
                  <span className="ae-chip-marker is-percent" aria-hidden="true"><bdi dir="ltr">{latestText}</bdi></span>
                )}
                {caption && (
                  <span className={`ae-chip-marker is-${caption.tone}`} aria-hidden="true">
                    {caption.labelKey ? t(caption.labelKey) : <bdi dir="ltr">{caption.percent}%</bdi>}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </article>
    ))}
  </div>
);

export default MasteryCardList;
