import { useTranslation } from 'react-i18next';
import { signed } from '../myGradesModel';

// Left to right in Arabic too, so the sign stays before the number.
const Points = ({ value }) => <bdi dir="ltr">{signed(value)}</bdi>;

const PointList = ({ className, title, points, total }) => (points.length === 0 ? null : (
  <div className={`mg-points ${className}`}>
    <h5><span>{title}</span><Points value={total} /></h5>
    <ul>
      {points.map(({ text, value }, index) => (
        <li key={index}><span dir="auto">{text}</span><strong><Points value={value} /></strong></li>
      ))}
    </ul>
  </div>
));

/** The teacher's points for one grade, with the teacher's own words. */
const GradeReasons = ({ id, marks, reasons }) => {
  const { t } = useTranslation('studentGrades');
  return (
    <div className="mg-reasons" id={id}>
      <h4>{reasons.addsUp ? t('reasons.how', { count: marks }) : t('reasons.notes')}</h4>
      <div className="mg-reasons-lists">
        <PointList className="is-good" title={t('reasons.good')} points={reasons.good} total={reasons.goodTotal} />
        <PointList className="is-work" title={t('reasons.work')} points={reasons.work} total={reasons.workTotal} />
      </div>
    </div>
  );
};

export default GradeReasons;
