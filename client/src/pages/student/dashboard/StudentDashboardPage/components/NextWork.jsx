import { ProgressBar, WorkAction } from '../../../../../components/student/WorkRow';
import useWorkText from '../../../../../components/student/useWorkText';

/** The one piece of work to do next. */
const NextWork = ({ row, loading, failed }) => {
  const { t, due, note } = useWorkText();

  if (!row) {
    return (
      <div className="student-next" aria-busy={loading}>
        <div className="student-next-main">
          <h2>{loading ? t('work.loading') : failed ? t('student.error.title') : t('work.home.allDone')}</h2>
          {loading || failed ? null : <p>{t('work.home.allDoneText')}</p>}
        </div>
      </div>
    );
  }

  return (
    <div className="student-next">
      <div className="student-next-main">
        <p className="student-next-top">
          <span>{t('work.home.next')}</span>
          <span>{due(row)}</span>
        </p>
        <h2 dir="auto">{row.title}</h2>
        <div className="student-next-progress">
          {row.progress.percent !== null ? <ProgressBar percent={row.progress.percent} label={note(row)} /> : null}
          <span>{note(row)}</span>
        </div>
      </div>
      <WorkAction row={row} className="sp-button student-next-button" />
    </div>
  );
};

export default NextWork;
