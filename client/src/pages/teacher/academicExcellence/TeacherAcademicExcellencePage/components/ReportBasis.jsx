import { formatSourceDate, reportedDrawerDetail, sourceTypeLabelKey } from '../utils/unitResultsPresentation';

const fewKey = (total) => {
  if (total === 1) return 'unitResults.reported.basedOnOne';
  if (total === 2) return 'unitResults.reported.basedOnTwo';
  return 'unitResults.reported.basedOnFew';
};

/** Under the report card level: the percent, the correct answers and the work it rests on. */
const ReportBasis = ({ reported, t, language = 'en' }) => {
  const detail = reportedDrawerDetail(reported || {});
  if (!detail) return null;
  const headline = detail.teacherScoreOnly
    ? t('unitResults.reported.teacherScore')
    : t('unitResults.reported.percentLine', { percent: detail.percent });

  return (
    <div className="ae-report-basis">
      <p className="ae-report-basis-head">{headline}</p>
      {!detail.teacherScoreOnly && (
        <>
          <p>{t(`unitResults.reported.method.${detail.method}`)}</p>
          {detail.total > 0 && (
            <p>{t('unitResults.reported.correctOf', { correct: detail.correct, total: detail.total })}</p>
          )}
          {detail.total > 0 && detail.unitemised && <p>{t('unitResults.reported.someUnitemised')}</p>}
          {detail.includesTeacherScore && <p>{t('unitResults.reported.includesTeacherScore')}</p>}
        </>
      )}
      {detail.sources.length > 0 && (
        <>
          <p className="ae-report-basis-label">{t('unitResults.reported.workUsed')}</p>
          <ul>
            {detail.sources.map((source, index) => (
              <li key={`${source.sourceType}-${source.title}-${index}`} dir="auto">
                {[
                  source.title || (source.sourceType ? t(sourceTypeLabelKey(source.sourceType)) : ''),
                  formatSourceDate(source.date, language)
                ].filter(Boolean).join(' · ')}
              </li>
            ))}
          </ul>
        </>
      )}
      {detail.fewQuestions !== null && (
        <p className="ae-report-basis-few">{t(fewKey(detail.fewQuestions), { n: detail.fewQuestions })}</p>
      )}
    </div>
  );
};

export default ReportBasis;
