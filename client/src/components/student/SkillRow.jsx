import { useTranslation } from 'react-i18next';
import { levelKey, levelSteps } from '../../utils/studentSkills';
import './SkillRow.css';

/** One skill: its name, the report's word for the level, and the level as steps. */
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

export default SkillRow;
