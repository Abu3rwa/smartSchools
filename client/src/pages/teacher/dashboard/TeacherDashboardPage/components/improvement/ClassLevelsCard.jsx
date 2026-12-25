import { Fragment, useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import PeriodButtons from '../../../../../../components/common/PeriodButtons';
import { isTooFew } from '../../../../../../utils/classLevel';
import { shortCodes } from '../../../../../../utils/standardCodes';
import SectionCard from '../SectionCard';
import useClassLevels from '../../hooks/useClassLevels';
import { academicExcellenceLink, filterByClass, lowestStandards, splitClassLevels } from '../../utils/improvementModel';
import QuizEvidence from './QuizEvidence';
import { LoadError } from './StatusBlocks';

const LEVELS = ['exceeds', 'meets', 'developing', 'beginning'];
const LOWEST_SHOWN = 4;
const NAMES_SLOT = '\u0000';

const entryKey = (entry) => `${entry.classId}:${entry.subjectId}`;

const entryName = (entry, showsClass) => [showsClass && entry.className, entry.subjectName].filter(Boolean).join(' · ');

// The same period and view as the card, so both screens show the same numbers.
const levelsLink = ({ entry, period, standardId }) => academicExcellenceLink({ entry, standardId, period, view: 'reported' });

/** A school with three levels has none above Meets. */
const levelsOf = (entry) => (entry.levelCount === 3 ? LEVELS.filter((level) => level !== 'exceeds') : LEVELS);

const ClassNumbers = ({ item, period, showsClass, titleId, t }) => {
    const { entry, levels, scored, therePercent } = item;
    const shown = levelsOf(entry);
    const hasExceeds = shown.includes('exceeds');
    return (
        <div className="ti-class-main">
            <h4 id={titleId}>
                <bdi>{showsClass ? entry.className : entry.subjectName}</bdi>
                {showsClass && <span><bdi>{entry.subjectName}</bdi></span>}
            </h4>
            <p className="ti-class-there">
                <b><bdi dir="ltr">{therePercent}%</bdi></b>
                <span>
                    <strong>{t(hasExceeds ? 'ofLevels' : 'ofLevelsMeets')}</strong>
                    {t('evidence.levelsThere', { there: levels.meets + levels.exceeds, count: scored })}
                    {' · '}
                    {t('evidence.standardCount', { count: entry.report.standardCount })}
                </span>
            </p>
            <span className="ti-levels" aria-hidden="true">
                {shown.filter((level) => levels[level] > 0).map((level) => (
                    <i key={level} data-level={level} style={{ flexGrow: levels[level] }} />
                ))}
            </span>
            <ul className="ti-legend">
                {shown.map((level) => (
                    <li key={level}>
                        <i data-level={level} aria-hidden="true" />{t(`levels.${level}`)} <b>{levels[level]}</b>
                    </li>
                ))}
            </ul>
            <div className="ti-class-actions">
                <Link className="ti-btn outline small" to={levelsLink({ entry, period })}>{t('open')}</Link>
                <QuizEvidence report={entry.report} className={entryName(entry, true)} />
            </div>
        </div>
    );
};

const StandardsList = ({ entry, period, t }) => {
    const [showsAll, setShowsAll] = useState(false);
    const listId = useId();
    const standards = lowestStandards(entry.standards);
    const codes = shortCodes(standards);
    const hasExceeds = levelsOf(entry).includes('exceeds');
    return (
        <div className="ti-standards">
            <p className="ti-standards-head">
                <span>{t('lowestFirst')}</span>
                <span>{t(hasExceeds ? 'there' : 'levels.meets')}</span>
            </p>
            <ul id={listId}>
                {(showsAll ? standards : standards.slice(0, LOWEST_SHOWN)).map((standard) => (
                    <li key={standard.id}>
                        <Link to={levelsLink({ entry, period, standardId: standard.id })} title={[standard.code, standard.name].filter(Boolean).join(' · ')}>
                            <span className="ti-standard-name" dir="auto">
                                <b><bdi>{codes.get(standard.id)}</bdi></b>
                                {standard.code && ` ${standard.name}`}
                            </span>
                            <span className="ti-standard-bar" aria-hidden="true"><i style={{ width: `${standard.percent}%` }} /></span>
                            <span className="ti-standard-there">
                                <b><bdi dir="ltr">{standard.percent}%</bdi></b>
                                <small>{t('xOfY', { there: standard.there, total: standard.scored })}</small>
                            </span>
                        </Link>
                    </li>
                ))}
            </ul>
            {standards.length > LOWEST_SHOWN && (
                <button
                    type="button"
                    className="ti-link"
                    aria-expanded={showsAll}
                    aria-controls={listId}
                    onClick={() => setShowsAll((value) => !value)}
                >
                    {showsAll ? t('showLowest', { count: LOWEST_SHOWN }) : t('showAll', { count: standards.length })}
                </button>
            )}
        </div>
    );
};

const ClassBlock = ({ item, period, showsClass, t }) => {
    const titleId = useId();
    return (
        <article className="ti-class" aria-labelledby={titleId}>
            <ClassNumbers item={item} period={period} showsClass={showsClass} titleId={titleId} t={t} />
            <StandardsList entry={item.entry} period={period} t={t} />
        </article>
    );
};

/** One quiet line for a class whose percent would not mean anything yet. */
const QuietRow = ({ entry, period, showsClass, note, children }) => (
    <div className="ti-class-quiet">
        <p>
            <Link to={levelsLink({ entry, period })}><bdi>{entryName(entry, showsClass)}</bdi></Link>
            {' '}
            <span>{note}</span>
        </p>
        {children}
    </div>
);

/** All classes still without a result, in one line. Each name opens its class. */
const NoResultsLine = ({ entries, period, showsClass, separator, t }) => {
    const [before, after] = t('noQuizzes', { classes: NAMES_SLOT }).split(NAMES_SLOT);
    return (
        <p className="ti-class-note">
            {before}
            {entries.map((entry, index) => (
                <Fragment key={entryKey(entry)}>
                    {index > 0 && separator}
                    <Link to={levelsLink({ entry, period })}>
                        <bdi>{[showsClass && entry.className, entry.subjectName].filter(Boolean).join(' · ')}</bdi>
                    </Link>
                </Fragment>
            ))}
            {after}
        </p>
    );
};

/**
 * Report card levels from quizzes on all standards, for each class. It reads
 * its own numbers, after the rest of the dashboard; `onlyWithLevels` keeps it
 * away until some class has a level.
 */
const ClassLevelsCard = ({ academicYear, classId, showsClass, version, onlyWithLevels = false }) => {
    const { t, i18n } = useTranslation('dashboard', { keyPrefix: 'teacherDashboard.improvement.classLevels' });
    const [picked, setPicked] = useState('');
    const { classes, period, loading, error, retry } = useClassLevels({ academicYear, period: picked, version });

    const { withLevels, withoutResults, failed } = splitClassLevels(filterByClass(classes || [], classId));
    const enough = withLevels.filter((item) => !isTooFew(item.scored));
    const tooFew = withLevels.filter((item) => isTooFew(item.scored));
    if (onlyWithLevels && !picked && withLevels.length === 0) return null;

    const shownPeriod = picked || period;
    return (
        <SectionCard
            className="ti-level-card"
            title={t('title')}
            subtitle={t('subtitle')}
            action={<PeriodButtons className="ti-filter ti-period" value={shownPeriod} onChange={setPicked} />}
        >
            {error && <LoadError message={t('failed')} retryLabel={t('retry')} onRetry={retry} />}
            {!error && !classes && <p className="ti-class-note" role="status">{t('loading')}</p>}
            {!error && classes && (
                <div className="ti-classes" aria-busy={loading}>
                    {enough.map((item) => (
                        <ClassBlock key={entryKey(item.entry)} item={item} period={period} showsClass={showsClass} t={t} />
                    ))}
                    {tooFew.map(({ entry, scored }) => (
                        <QuietRow key={entryKey(entry)} entry={entry} period={period} showsClass={showsClass} note={t('tooFew', { count: scored })}>
                            <QuizEvidence report={entry.report} className={entryName(entry, true)} />
                        </QuietRow>
                    ))}
                    {failed.map((entry) => (
                        <QuietRow key={entryKey(entry)} entry={entry} period={period} showsClass={showsClass} note={t('failed')} />
                    ))}
                    {withLevels.length === 0 && failed.length === 0 && (
                        <p className="ti-class-empty"><b>{t('emptyPeriod')}</b> {t('emptyHint')}</p>
                    )}
                    {withoutResults.length > 0 && (
                        <NoResultsLine
                            entries={withoutResults}
                            period={period}
                            showsClass={showsClass}
                            separator={i18n.resolvedLanguage === 'ar' ? '، ' : ', '}
                            t={t}
                        />
                    )}
                </div>
            )}
        </SectionCard>
    );
};

export default ClassLevelsCard;
