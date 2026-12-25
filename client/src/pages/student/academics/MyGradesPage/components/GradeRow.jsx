import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { localeOf } from '../../../../../utils/studentWork';
import { gradeTypeLabel } from '../../../../../utils/gradeLabels';
import { gradeHeading, gradePercent, lessonNames, readRemarks } from '../myGradesModel';
import GradeReasons from './GradeReasons';

const TONES = ['quiz', 'homework', 'classwork', 'daily'];

/** One grade: what it was, the mark, and the teacher's reasons behind "See why". */
const GradeRow = ({ grade }) => {
  const { t, i18n } = useTranslation('studentGrades');
  const [open, setOpen] = useState(false);
  const typeKey = grade.gradeType || grade.category;
  const { title, type } = gradeHeading(grade.title, gradeTypeLabel(t, typeKey));
  const day = new Date(grade.date).toLocaleDateString(localeOf(i18n.language), { weekday: 'short', day: 'numeric', month: 'short' });
  const percent = gradePercent(grade);
  const reasons = readRemarks(grade);
  const reasonsId = `mg-reasons-${grade._id}`;
  const action = open ? t('reasons.close') : t('reasons.open');

  return (
    <li className="mg-grade">
      <div className="sp-row">
        <div className="sp-row-main">
          <div className="sp-row-top">
            {type ? <span className={`mg-type${TONES.includes(typeKey) ? ` is-${typeKey}` : ''}`}>{type}</span> : null}
            <span>{day}</span>
            {grade.subject?.name ? <bdi>{grade.subject.name}</bdi> : null}
          </div>
          <h3 className="sp-row-title" dir="auto">{title}</h3>
          {lessonNames(grade.lessonPlanIds, (number) => t('list.lessonNumber', { number })).map((name, index) => (
            <p key={index} className="sp-row-line">{t('list.lesson')} <bdi>{name}</bdi></p>
          ))}
          {reasons.note ? <p className="sp-row-line">{t('list.note')} <bdi>{reasons.note}</bdi></p> : null}
        </div>
        <div className="sp-row-progress">
          <div className="mg-mark">
            <span>{t('list.mark', { marks: grade.marks, max: grade.maxMarks })}</span>
            {percent === null ? null : <span>{percent}%</span>}
          </div>
          {percent === null ? null : (
            <div className="sp-bar" aria-hidden="true"><span style={{ inlineSize: `${Math.min(percent, 100)}%` }} /></div>
          )}
        </div>
        <div className="mg-row-action">
          {reasons.hasPoints ? (
            <button
              type="button"
              className="sp-button sp-button--quiet"
              aria-expanded={open}
              aria-controls={open ? reasonsId : undefined}
              aria-label={`${action}: ${title}, ${day}`}
              onClick={() => setOpen(!open)}
            >
              {action}
            </button>
          ) : null}
        </div>
      </div>
      {open && reasons.hasPoints ? <GradeReasons id={reasonsId} marks={grade.marks} reasons={reasons} /> : null}
    </li>
  );
};

export default GradeRow;
