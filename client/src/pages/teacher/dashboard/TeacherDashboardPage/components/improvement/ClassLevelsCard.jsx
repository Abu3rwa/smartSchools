import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { HiOutlineChartBar } from 'react-icons/hi';
import SectionCard from '../SectionCard';
import { academicExcellenceLink, classLevels } from '../../utils/improvementModel';
import QuizEvidence from './QuizEvidence';

const LEVELS = ['beginning', 'developing', 'meets', 'exceeds'];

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
    const { levels, scored, therePercent } = classLevels(entry);
    const hasLevels = entry.status !== 'failed' && scored > 0;
    return (
        <div className="ti-class">
            <Link className="ti-class-link" to={academicExcellenceLink({ entry })}>
                <span className="ti-class-line">
                    <strong><bdi>{entry.className}</bdi></strong>
                    <span className="ti-class-unit">
                        <bdi>{[entry.subjectName, entry.unitTitle].filter(Boolean).join(' · ')}</bdi>
                    </span>
                    {hasLevels && <span className="ti-class-there">{t('there', { percent: therePercent })}</span>}
                </span>
                {hasLevels
                    ? <LevelsBar levels={levels} t={t} />
                    : <span className="ti-class-note">{t(entry.status === 'failed' ? 'failed' : 'noQuizzes')}</span>}
            </Link>
            {hasLevels && <QuizEvidence report={entry.report} className={entry.className} />}
        </div>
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
