import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import SkillRow from '../../../../../components/student/SkillRow';
import { useStudentSkills } from '../../../../../hooks/useStudentWork';

const SHOWN_SKILLS = 4;
const LINKS = [
  { key: 'skills', to: '/portal/my-skills' },
  { key: 'grades', to: '/portal/my-grades' },
  { key: 'results', to: '/portal/my-results' },
  { key: 'attendance', to: '/portal/student-attendance' },
];

/** The first skill levels, and the ways to see how you are doing. `ready` waits for My work. */
const ProgressPanel = ({ ready }) => {
  const { t } = useTranslation('assignments');
  const [picked, setPicked] = useState('');
  const { subjects, subjectId, skills, levelCount, hasData, loading, error, reload } = useStudentSkills(picked, ready);

  const renderSkills = () => {
    if (hasData && skills.length > 0) {
      return (
        <ul className="student-progress-skills">
          {skills.slice(0, SHOWN_SKILLS).map((skill) => <SkillRow key={skill.id} skill={skill} levelCount={levelCount} />)}
        </ul>
      );
    }
    if (hasData) return <p className="student-progress-note">{t('work.skills.empty')}</p>;
    if (error && !loading) {
      return (
        <div className="student-progress-note" role="alert">
          <p>{t('work.skills.error')}</p>
          <button type="button" className="sp-chip" onClick={reload}>{t('student.error.retry')}</button>
        </div>
      );
    }
    return (
      <div className="student-progress-loading" role="status" aria-label={t('work.skills.loading')}>
        {Array.from({ length: SHOWN_SKILLS }, (_, index) => <span key={index} />)}
      </div>
    );
  };

  return (
    <section className="student-progress-panel" aria-labelledby="student-progress-title">
      <h2 id="student-progress-title">{t('work.skills.title')}</h2>
      <p>{t('work.skills.text')}</p>
      {subjects.length > 1 ? (
        <div className="sp-chips" role="group" aria-label={t('work.views.subject')}>
          {subjects.map(({ id, name }) => (
            <button key={id} type="button" className="sp-chip" aria-pressed={id === subjectId} onClick={() => setPicked(id)}>
              {name}
            </button>
          ))}
        </div>
      ) : null}
      <div aria-busy={loading}>{renderSkills()}</div>
      <Link className="is-main" to="/portal/my-assignments?category=practice">{t('work.home.progress.practice')}</Link>
      {LINKS.map(({ key, to }) => <Link key={key} to={to}>{t(`work.home.progress.${key}`)}</Link>)}
    </section>
  );
};

export default ProgressPanel;
