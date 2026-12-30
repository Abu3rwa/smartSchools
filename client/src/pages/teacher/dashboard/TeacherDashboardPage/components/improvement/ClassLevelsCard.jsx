import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import PeriodButtons from '../../../../../../components/common/PeriodButtons';
import { isTooFew } from '../../../../../../utils/classLevel';
import { shortCodes } from '../../../../../../utils/standardCodes';
import SectionCard from '../SectionCard';
import useClassLevels from '../../hooks/useClassLevels';
import { academicExcellenceLink, filterByClass, lowestStandards, splitClassLevels } from '../../utils/improvementModel';
import { RING_LEVELS, ringLevelsOf } from '../../utils/levelRing';
import { ClassRing, EmptyRing } from './ClassRing';
import QuizEvidence from './QuizEvidence';
import { LoadError } from './StatusBlocks';

const LOWEST_SHOWN = 4;
const MOST_IN_A_ROW = 3;

const entryKey = (entry) => `${entry.classId}:${entry.subjectId}`;

const entryName = (entry, showsClass) => [showsClass && entry.className, entry.subjectName].filter(Boolean).join(' · ');

// The same period and view as the card, so both screens show the same numbers.
const levelsLink = ({ entry, period, standardId }) => academicExcellenceLink({ entry, standardId, period, view: 'reported' });

const StandardsList = ({ entry, period, t }) => {
    const [showsAll, setShowsAll] = useState(false);
    const listId = useId();
    const titleId = useId();
    const standards = lowestStandards(entry.standards);
    const codes = shortCodes(standards);
    const hasExceeds = ringLevelsOf(entry).includes('exceeds');
    return (
        <section className="ti-standards" aria-labelledby={titleId}>
            <h4 id={titleId}><bdi>{entryName(entry, true)}</bdi></h4>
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
            <div className="ti-class-actions">
                <Link className="ti-btn outline small" to={levelsLink({ entry, period })}>{t('open')}</Link>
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
        </section>
    );
};

/** One quiet line for a class that could not load, so it never looks like a class without results. */
const FailedRow = ({ entry, period, showsClass, t }) => (
    <p className="ti-class-failed">
        <Link to={levelsLink({ entry, period })}><bdi>{entryName(entry, showsClass)}</bdi></Link>
        {' '}
        <span>{t('failed')}</span>
    </p>
);

const LevelsLegend = ({ entries, t }) => {
    const shown = entries.some((entry) => ringLevelsOf(entry).includes('exceeds')) ? RING_LEVELS : ringLevelsOf(entries[0]);
    return (
        <ul className="ti-legend">
            {shown.map((level) => (
                <li key={level}><i data-level={level} aria-hidden="true" />{t(`levels.${level}`)}</li>
            ))}
        </ul>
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
    const ringCount = withLevels.length + withoutResults.length;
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
                    {withLevels.length === 0 && failed.length === 0 && (
                        <p className="ti-class-empty"><b>{t('emptyPeriod')}</b> {t('emptyHint')}</p>
                    )}
                    {ringCount > 0 && (
                        <div className="ti-class-view">
                            <ul className="ti-rings" data-row={Math.min(ringCount, MOST_IN_A_ROW)}>
                                {enough.map((item) => (
                                    <ClassRing
                                        key={entryKey(item.entry)}
                                        item={item}
                                        separator={i18n.resolvedLanguage === 'ar' ? '، ' : ', '}
                                        t={t}
                                    />
                                ))}
                                {tooFew.map(({ entry, scored }) => (
                                    <EmptyRing
                                        key={entryKey(entry)}
                                        entry={entry}
                                        to={levelsLink({ entry, period })}
                                        note={t('tooFew', { count: scored })}
                                    >
                                        <QuizEvidence report={entry.report} className={entryName(entry, true)} />
                                    </EmptyRing>
                                ))}
                                {withoutResults.map((entry) => (
                                    <EmptyRing
                                        key={entryKey(entry)}
                                        entry={entry}
                                        to={levelsLink({ entry, period })}
                                        note={t('noResults')}
                                    />
                                ))}
                            </ul>
                            {enough.length > 0 && (
                                <div className="ti-class-lists" data-row={Math.min(enough.length, MOST_IN_A_ROW)}>
                                    {enough.map(({ entry }) => (
                                        <StandardsList key={entryKey(entry)} entry={entry} period={period} t={t} />
                                    ))}
                                </div>
                            )}
                        </div>
                    )}
                    {failed.map((entry) => (
                        <FailedRow key={entryKey(entry)} entry={entry} period={period} showsClass={showsClass} t={t} />
                    ))}
                    {enough.length > 0 && <LevelsLegend entries={enough.map((item) => item.entry)} t={t} />}
                </div>
            )}
        </SectionCard>
    );
};

export default ClassLevelsCard;
