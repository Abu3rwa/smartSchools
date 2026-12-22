import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { HiOutlineChartBar } from 'react-icons/hi';
import SectionCard from '../SectionCard';
import { academicExcellenceLink, classLevels } from '../../utils/improvementModel';

const LEVELS = ['notYet', 'approaching', 'meets', 'exceeds'];

const LevelsBar = ({ levels, t }) => (
    <span
        className="ti-levels"
        role="img"
        aria-label={LEVELS.map((level) => `${t(`levels.${level}`)}: ${levels[level]}`).join(', ')}
    >
        {LEVELS.filter((level) => levels[level] > 0).map((level) => (
            <i key={level} data-level={level} style={{ flexGrow: levels[level] }}>{levels[level]}</i>
        ))}
    </span>
);

const ClassRow = ({ entry, t }) => {
    const { levels, therePercent } = entry.status === 'ready' ? classLevels(entry) : {};
    return (
        <Link className="ti-class" to={academicExcellenceLink({ entry })}>
            <span className="ti-class-line">
                <strong><bdi>{entry.className}</bdi></strong>
                <span className="ti-class-unit">
                    <bdi>{[entry.subjectName, entry.unitTitle].filter(Boolean).join(' · ')}</bdi>
                </span>
                {entry.status === 'ready' && <span className="ti-class-there">{t('there', { percent: therePercent })}</span>}
            </span>
            {entry.status === 'ready'
                ? <LevelsBar levels={levels} t={t} />
                : <span className="ti-class-note">{t(entry.status)}</span>}
        </Link>
    );
};

const ClassLevelsCard = ({ classes }) => {
    const { t } = useTranslation('dashboard', { keyPrefix: 'teacherDashboard.improvement.classLevels' });

    return (
        <SectionCard title={t('title')} subtitle={t('subtitle')} icon={HiOutlineChartBar} tone="blue">
            <div className="ti-classes">
                {classes.map((entry) => (
                    <ClassRow key={`${entry.classId}:${entry.subjectId}`} entry={entry} t={t} />
                ))}
            </div>
            <ul className="ti-legend">
                {LEVELS.map((level) => (
                    <li key={level}><i data-level={level} aria-hidden="true" />{t(`levels.${level}`)}</li>
                ))}
            </ul>
        </SectionCard>
    );
};

export default ClassLevelsCard;
