import { HiStar } from 'react-icons/hi';
import {
  cellKey,
  indexCells,
  isLowerPrecision,
  levelPresentation,
  reportedBadges,
  reportedLevelPresentation
} from '../utils/unitResultsPresentation';

const StudentFlags = ({ flags, t }) => {
  if (!flags) return null;
  const badges = [];
  if (flags.absences > 0) {
    badges.push(
      <span key="absences" className="unit-results-flag" title={t('unitResults.flags.absences')}>
        {t('unitResults.flags.absencesShort')} {flags.absences}
      </span>
    );
  }
  if (flags.hasSupportCase) {
    badges.push(
      <span key="support" className="unit-results-flag" title={t('unitResults.flags.support')}>
        {t('unitResults.flags.supportShort')}
      </span>
    );
  }
  return badges.length > 0 ? <span className="unit-results-flags">{badges}</span> : null;
};

const CurrentLegend = ({ t }) => (
  <div className="unit-results-legend">
    {['met', 'not_yet', 'insufficient', 'no_evidence'].map((level) => {
      const presentation = levelPresentation(level);
      return (
        <span key={level} className={`unit-results-legend-item ${presentation.className}`}>
          <span className="unit-results-legend-dot">{presentation.symbol}</span>
          {t(presentation.labelKey)}
        </span>
      );
    })}
  </div>
);

const ReportedLegend = ({ levelCount, t }) => (
  <div className="unit-results-legend">
    {Array.from({ length: levelCount }, (_, index) => index + 1).map((level) => {
      const presentation = reportedLevelPresentation(level, levelCount);
      return (
        <span key={level} className={`unit-results-legend-item reported ${presentation.tone}`}>
          <span className="unit-results-legend-dot">{level}</span>
          {t(presentation.labelKey)}
        </span>
      );
    })}
  </div>
);

const CurrentCell = ({ cell, t }) => {
  const level = cell?.level || 'no_evidence';
  const presentation = levelPresentation(level);
  const lowerPrecision = isLowerPrecision(cell?.latest?.precision);
  const title = [
    t(presentation.labelKey),
    cell?.latest?.sourceTitle || '',
    lowerPrecision ? t('unitResults.grid.lowerPrecision') : ''
  ].filter(Boolean).join(' · ');

  return (
    <td className={presentation.className} title={title}>
      <span className="unit-results-cell-symbol">{presentation.symbol}</span>
      {lowerPrecision && <span className="unit-results-lower-precision" aria-hidden="true">~</span>}
    </td>
  );
};

const ReportedCell = ({ cell, levelCount, student, standard, t, onOverride }) => {
  const reported = cell?.reported || {};
  const level = reported.level;
  const presentation = reportedLevelPresentation(level, levelCount);
  const badges = reportedBadges(reported);
  const title = [
    t(presentation.labelKey),
    reported.overridden ? reported.overrideReason : '',
    reported.provisional ? t('unitResults.reported.provisional') : '',
    reported.needsConfirmation ? t('unitResults.reported.confirm') : ''
  ].filter(Boolean).join(' · ');
  const clickable = Boolean(onOverride);
  const cellLabel = [
    student.name || student.id,
    standard.code || standard.name,
    t(presentation.labelKey),
    ...badges.map((badge) => t(badge.labelKey))
  ].filter(Boolean).join(' · ');

  return (
    <td
      className={`reported ${presentation.tone}`}
      title={title}
      aria-label={clickable ? cellLabel : undefined}
      onClick={clickable ? () => onOverride(student, standard, cell) : undefined}
      role={clickable ? 'button' : undefined}
      tabIndex={clickable ? 0 : undefined}
      onKeyDown={clickable ? (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onOverride(student, standard, cell);
        }
      } : undefined}
    >
      <span className="unit-results-cell-symbol">{Number.isFinite(level) ? level : '–'}</span>
      {badges.length > 0 && (
        <span className="unit-results-cell-badges">
          {badges.map((badge) => (
            <span key={badge.tone} className={`unit-results-cell-badge ${badge.tone}`}>
              {t(badge.labelKey)}
            </span>
          ))}
        </span>
      )}
    </td>
  );
};

const StandardMasteryGrid = ({
  standards,
  students,
  cells,
  t,
  mode = 'current',
  levelCount = 4,
  onOverride
}) => {
  const cellMap = indexCells(cells);
  const reported = mode === 'reported';

  return (
    <section className="teacher-ae-panel unit-results-grid-panel">
      <div className="unit-results-grid-header">
        <h2>{reported ? t('unitResults.grid.reportedTitle') : t('unitResults.grid.title')}</h2>
        {reported ? <ReportedLegend levelCount={levelCount} t={t} /> : <CurrentLegend t={t} />}
      </div>
      <div className="unit-results-grid-wrap">
        <table className="teacher-ae-heatmap unit-results-grid">
          <thead>
            <tr>
              <th scope="col" className="unit-results-student-col">{t('unitResults.grid.student')}</th>
              {standards.map((standard) => (
                <th
                  key={standard.id}
                  scope="col"
                  title={standard.name || standard.code}
                  className={standard.isPriority ? 'unit-results-priority-col' : ''}
                >
                  {standard.isPriority && (
                    <HiStar className="unit-results-star" aria-label={t('unitResults.priority')} />
                  )}
                  {standard.code || standard.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {students.map((student) => (
              <tr key={student.id}>
                <td className="unit-results-student-col">
                  <span className="unit-results-student-name">{student.name || student.id}</span>
                  <StudentFlags flags={student.flags} t={t} />
                </td>
                {standards.map((standard) => {
                  const cell = cellMap.get(cellKey(student.id, standard.id));
                  return reported ? (
                    <ReportedCell
                      key={standard.id}
                      cell={cell}
                      levelCount={levelCount}
                      student={student}
                      standard={standard}
                      t={t}
                      onOverride={onOverride}
                    />
                  ) : (
                    <CurrentCell key={standard.id} cell={cell} t={t} />
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
};

export default StandardMasteryGrid;
