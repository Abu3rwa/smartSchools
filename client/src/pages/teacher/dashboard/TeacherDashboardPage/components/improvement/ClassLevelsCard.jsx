import { Fragment } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import SectionCard from '../SectionCard';
import { academicExcellenceLink, splitClassLevels } from '../../utils/improvementModel';
import QuizEvidence from './QuizEvidence';

const LEVELS = ['beginning', 'developing', 'meets', 'exceeds'];
const NAMES_SLOT = '\u0000';

const entryKey = (entry) => `${entry.classId}:${entry.subjectId}`;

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

/** The class and subject, linked to its results. The link covers the whole row. */
const ClassName = ({ entry, showsClass }) => (
    <Link className="ti-class-link" to={academicExcellenceLink({ entry })}>
        {showsClass && <strong><bdi>{entry.className}</bdi></strong>}
        <span><bdi>{[entry.subjectName, entry.unitTitle].filter(Boolean).join(' · ')}</bdi></span>
    </Link>
);

const Percent = ({ value, t }) => (
    <span className="ti-class-there"><b>{`${value}%`}</b> <span>{t('ofLevels')}</span></span>
);

const ClassRow = ({ item, isOnly, showsClass, t }) => {
    const { entry, levels, therePercent } = item;
    return (
        <div className={`ti-class${isOnly ? ' only' : ''}`}>
            <Percent value={therePercent} t={t} />
            <ClassName entry={entry} showsClass={showsClass} />
            <QuizEvidence report={entry.report} className={entry.className} />
            <LevelsBar levels={levels} t={t} />
        </div>
    );
};

const FailedRow = ({ entry, showsClass, t }) => (
    <div className="ti-class failed">
        <ClassName entry={entry} showsClass={showsClass} />
        <span className="ti-class-note">{t('failed')}</span>
    </div>
);

/** All classes still without a result, in one line. Each name opens its class. */
const NoResultsLine = ({ entries, showsClass, separator, t }) => {
    const [before, after] = t('noQuizzes', { classes: NAMES_SLOT }).split(NAMES_SLOT);
    return (
        <p className="ti-class-note">
            {before}
            {entries.map((entry, index) => (
                <Fragment key={entryKey(entry)}>
                    {index > 0 && separator}
                    <Link to={academicExcellenceLink({ entry })}>
                        <bdi>{[showsClass && entry.className, entry.subjectName].filter(Boolean).join(' · ')}</bdi>
                    </Link>
                </Fragment>
            ))}
            {after}
        </p>
    );
};

const ClassLevelsCard = ({ classes, showsClass }) => {
    const { t, i18n } = useTranslation('dashboard', { keyPrefix: 'teacherDashboard.improvement.classLevels' });
    const { withLevels, withoutResults, failed } = splitClassLevels(classes);

    return (
        <SectionCard className="ti-level-card" title={t('title')} subtitle={t('subtitle')}>
            <div className="ti-classes">
                {withLevels.map((item) => (
                    <ClassRow
                        key={entryKey(item.entry)}
                        item={item}
                        isOnly={withLevels.length === 1}
                        showsClass={showsClass}
                        t={t}
                    />
                ))}
                {failed.map((entry) => (
                    <FailedRow key={entryKey(entry)} entry={entry} showsClass={showsClass} t={t} />
                ))}
                <div className="ti-classes-foot">
                    {withLevels.length > 0 && (
                        <ul className="ti-legend">
                            {LEVELS.map((level) => (
                                <li key={level}><i data-level={level} aria-hidden="true" />{t(`levels.${level}`)}</li>
                            ))}
                        </ul>
                    )}
                    {withoutResults.length > 0 && (
                        <NoResultsLine
                            entries={withoutResults}
                            showsClass={showsClass}
                            separator={i18n.resolvedLanguage === 'ar' ? '، ' : ', '}
                            t={t}
                        />
                    )}
                </div>
            </div>
        </SectionCard>
    );
};

export default ClassLevelsCard;
