import { Link } from 'react-router-dom';
import { ringArcs, ringLevelsOf } from '../../utils/levelRing';
import QuizEvidence from './QuizEvidence';

const PERCENT_SLOT = '\u0000';

const fullName = (entry) => [entry.className, entry.subjectName].filter(Boolean).join(' · ');

/** The ring itself. With no arcs, only its grey track shows. */
export const Ring = ({ arcs, label, children }) => (
    <div className="ti-ring">
        <svg viewBox="0 0 100 100" role="img" aria-label={label}>
            {arcs.length === 0 && <circle className="ti-ring-track" cx="50" cy="50" r="45" />}
            {arcs.map(({ level, start, length }) => (
                <circle
                    key={level}
                    data-level={level}
                    cx="50"
                    cy="50"
                    r="45"
                    pathLength="360"
                    strokeDasharray={`${length} ${360 - length}`}
                    strokeDashoffset={-start}
                />
            ))}
        </svg>
        <div className="ti-ring-text">{children}</div>
    </div>
);

const Subject = ({ entry }) => <p className="ti-ring-subject"><bdi>{entry.subjectName}</bdi></p>;

/** A class with levels: its split round the ring, and every number in words for screen readers. */
export const ClassRing = ({ item, separator, t }) => {
    const { entry, levels, scored, therePercent } = item;
    const shown = ringLevelsOf(entry);
    const meaning = t(shown.includes('exceeds') ? 'ofLevels' : 'ofLevelsMeets');
    const counts = shown.map((level) => `${t(`levels.${level}`)} ${levels[level]}`).join(separator);
    const [before, after] = t('percentThere', { percent: PERCENT_SLOT }).split(PERCENT_SLOT);
    return (
        <li className="ti-ring-item">
            <Ring arcs={ringArcs(levels, shown)} label={`${fullName(entry)}: ${therePercent}% ${meaning}. ${counts}`}>
                <span className="ti-ring-name" dir="auto" title={entry.className} aria-hidden="true"><bdi>{entry.className}</bdi></span>
                <span className="ti-ring-there" title={`${therePercent}% ${meaning}`} aria-hidden="true">
                    {before}<b><bdi dir="ltr">{therePercent}%</bdi></b>{after}
                </span>
            </Ring>
            <Subject entry={entry} />
            <ul className="ti-ring-counts" aria-hidden="true">
                {shown.map((level) => (
                    <li key={level} title={t(`levels.${level}`)}><i data-level={level} />{levels[level]}</li>
                ))}
            </ul>
            <p className="ti-ring-note">
                <span>{t('evidence.levelsThere', { there: levels.meets + levels.exceeds, count: scored })}</span>
                {' · '}
                <span>{t('evidence.standardCount', { count: entry.report.standardCount })}</span>
            </p>
            <QuizEvidence report={entry.report} className={fullName(entry)} />
        </li>
    );
};

/** A grey ring for a class whose percent would not mean anything yet. Its name opens the class. */
export const EmptyRing = ({ entry, to, note, children }) => (
    <li className="ti-ring-item">
        <Ring arcs={[]} label={`${fullName(entry)}: ${note}`}>
            <Link className="ti-ring-name" dir="auto" to={to} title={entry.className}><bdi>{entry.className}</bdi></Link>
        </Ring>
        <Subject entry={entry} />
        <p className="ti-ring-note">{note}</p>
        {children}
    </li>
);
