import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useStudentSkills } from '../../../../hooks/useStudentWork';
import { levelKey, levelSteps } from '../../../../utils/studentSkills';
import '../../../../components/student/studentPortal.css';
import './StudentSkillsPage.css';

const SkillRow = ({ skill, levelCount }) => {
  const { t } = useTranslation('assignments');
  const word = t(`work.skills.levels.${levelKey(skill.level, levelCount)}`);
  return (
    <li className="my-skill">
      <div className="my-skill-top">
        <span className="my-skill-name">{skill.name}</span>
        <strong>{word}</strong>
      </div>
      <div
        className="my-skill-steps"
        role="img"
        aria-label={t('work.skills.levelOf', { word, level: skill.level, whole: levelCount })}
      >
        {levelSteps(skill.level, levelCount).map((reached, index) => (
          <span key={index} className={reached ? 'is-reached' : ''} />
        ))}
      </div>
    </li>
  );
};

/** The student's own report level for each skill, one subject at a time. */
const StudentSkillsPage = () => {
  const { t } = useTranslation('assignments');
  const [picked, setPicked] = useState('');
  const { subjects, subjectId, skills, levelCount, hasData, loading, error, reload } = useStudentSkills(picked);

  const renderBody = () => {
    if (!hasData && loading) {
      return (
        <div className="sp-loading" role="status" aria-label={t('work.skills.loading')}>
          <span /><span /><span />
        </div>
      );
    }
    if (!hasData && error) {
      return (
        <div className="sp-note" role="alert">
          <p>{t('work.skills.error')}</p>
          <button type="button" className="sp-button" onClick={reload}>{t('student.error.retry')}</button>
        </div>
      );
    }
    if (skills.length === 0) return <p className="sp-note">{t('work.skills.empty')}</p>;
    return (
      <ul className="my-skills-list">
        {skills.map((skill) => <SkillRow key={skill.id} skill={skill} levelCount={levelCount} />)}
      </ul>
    );
  };

  return (
    <div className="sp-page my-skills">
      <header className="my-skills-head">
        <h1>{t('work.skills.title')}</h1>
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
      </header>
      <div className="my-skills-body">
        <div aria-busy={loading}>{renderBody()}</div>
        <footer className="my-skills-footer">
          <Link className="sp-button sp-button--auto" to="/portal/my-assignments?category=practice">
            {t('work.home.progress.practice')}
          </Link>
          <Link to="/portal/my-grades">{t('work.home.progress.grades')}</Link>
        </footer>
      </div>
    </div>
  );
};

export default StudentSkillsPage;
