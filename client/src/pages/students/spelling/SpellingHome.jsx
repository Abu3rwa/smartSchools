import { useState } from 'react';
import SpellingWordAudio from '../SpellingWordAudio';
import { formatDay } from './spellingDates';
import { MAX_MISTAKE_DOTS, isGradedQuiz, isTestOpen, pastTest, pastTests, showWordsToLearn, soFar, wordsToLearn } from './spellingStudentModel';

const PAST_STEP = 5;

const LANTERN_PATH = 'M12 5.4c3.3 0 6.8 2.2 7.9 6.1.9 3.2.3 6.6-1.5 9.3-1.6 2.4-3.9 3.8-6.4 3.8s-4.8-1.4-6.4-3.8c-1.8-2.7-2.4-6.1-1.5-9.3C5.2 7.6 8.7 5.4 12 5.4Z';
const HERO_LANTERNS = [[562, 46, '#ffb84d'], [617, 55, '#ff9b7a'], [672, 59, '#ffd25e'], [727, 55, '#ff9b7a'], [782, 46, '#ffb84d']];

// Lanterns on a string over the water at night. It sits behind the cards, so it is hidden from screen readers.
const NightScene = () => (
    <svg className="spl-hero__scene" viewBox="0 0 1200 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
        <rect width="1200" height="300" fill="#17455f" />
        <rect y="128" width="1200" height="82" fill="#2a6a80" />
        <circle cx="695" cy="208" r="92" fill="#f3b562" opacity=".35" />
        <circle cx="695" cy="208" r="58" fill="#ffd25e" />
        <path d="M0 210c140-50 260-54 380-14 90-20 160-16 210 14zM820 210c80-44 200-56 380-26v26z" fill="#0f3a50" />
        <rect y="209" width="1200" height="91" fill="#0f7f9c" />
        <g stroke="#ffe08a" strokeWidth="5" strokeLinecap="round"><path d="M652 226h86M666 243h58M640 260h48M704 260h44M674 277h42" /></g>
        <g stroke="#58c3cf" strokeWidth="4" strokeLinecap="round"><path d="M566 238h36M812 244h40M590 280h50M790 278h36" /></g>
        <path d="M420 -10Q695 140 970 -10" fill="none" stroke="#0d2b45" strokeWidth="3" />
        {HERO_LANTERNS.map(([x, y, fill]) => (
            <g key={x} transform={`translate(${x} ${y}) scale(1.9)`}>
                <path d={LANTERN_PATH} fill={fill} />
                <ellipse cx="12" cy="15.3" rx="3.6" ry="5" fill="#fff6d6" />
                <path d="M8 3.4h8v2H8zM10.6 25h2.8v5h-2.8z" fill="#5c3a21" />
            </g>
        ))}
    </svg>
);

export const MistakeDots = ({ progress, size = 'small' }) => {
    if (progress.kind === 'bar') {
        return (
            <span className="spl-bar spl-bar--mistakes" aria-hidden="true">
                <span style={{ inlineSize: `${(progress.used / progress.allowed) * 100}%` }} />
            </span>
        );
    }
    return (
        <span className={`spl-dots spl-dots--${size}`} aria-hidden="true">
            {Array.from({ length: Math.min(progress.allowed, MAX_MISTAKE_DOTS) }, (_, index) => (
                <span key={index} className={index < progress.used ? 'is-used' : ''} />
            ))}
        </span>
    );
};

const OpenTest = ({ session, onGoOn, t }) => {
    const sums = soFar(session);
    const progress = sums.progress;
    const nextWord = sums.done + 1;
    return (
        <>
            <section className="spl-hero__card spl-hero__main" aria-labelledby="spl-open-title">
                <div>
                    <p className="spl-kicker">{t('studentPage.home.kicker')}</p>
                    <h1 id="spl-open-title">{t('studentPage.home.openTitle')}</h1>
                    <p className="spl-muted">
                        {sums.done === 0
                            ? t('studentPage.home.openStart')
                            : t('studentPage.home.openDone', { count: sums.done, next: nextWord })}
                    </p>
                </div>
                <button type="button" className="spl-primary spl-primary--big" onClick={onGoOn}>{t('studentPage.home.goOn')}</button>
                <p className="spl-muted spl-small">{t('studentPage.home.stayOnPage')}</p>
            </section>
            <section className="spl-hero__card spl-hero__side" aria-labelledby="spl-sofar-title">
                <h2 id="spl-sofar-title">{t('studentPage.home.soFar')}</h2>
                {sums.showRight ? (
                    <p className="spl-muted spl-strong">
                        <strong className="spl-big-number spl-big-number--right">{sums.right}</strong>{' '}
                        {t('studentPage.home.rightOf', { count: sums.done })}
                    </p>
                ) : (
                    <p className="spl-muted spl-strong">
                        <strong className="spl-big-number">{progress.answered}</strong>{' '}
                        {t('studentPage.home.quizOf', { total: progress.total })}
                    </p>
                )}
                {progress.kind === 'count' ? (
                    <p className="spl-strong">{t('studentPage.home.quizNoScore')}</p>
                ) : (
                    <>
                        <MistakeDots progress={progress} size="big" />
                        <p className="spl-strong">{t('studentPage.mistakesLeft', { count: progress.left })}</p>
                    </>
                )}
            </section>
        </>
    );
};

const NoTest = ({ learnWords, onLookForTest, checking, t, language }) => {
    const next = learnWords[0];
    return (
        <>
            <section className="spl-hero__card spl-hero__main" aria-labelledby="spl-none-title">
                <div>
                    <p className="spl-kicker">{t('studentPage.home.kickerNone')}</p>
                    <h1 id="spl-none-title">{t('studentPage.home.noneTitle')}</h1>
                    <p className="spl-muted">{t('studentPage.home.noneLine')}</p>
                </div>
                <button type="button" className="spl-primary spl-primary--big" onClick={onLookForTest} disabled={checking} aria-busy={checking}>
                    {checking ? t('studentPage.home.looking') : t('studentPage.home.lookForTest')}
                </button>
            </section>
            <section className="spl-hero__card spl-hero__side" aria-labelledby="spl-learn-card-title">
                <h2 id="spl-learn-card-title">{t('studentPage.home.wordsToLearn')}</h2>
                {learnWords.length > 0 ? (
                    <>
                        <p className="spl-muted spl-strong">
                            <strong className="spl-big-number spl-big-number--wrong">{learnWords.length}</strong>{' '}
                            {t('studentPage.home.toTryAgain', { count: learnWords.length })}
                        </p>
                        <p className="spl-muted">
                            {next.now
                                ? t('studentPage.home.nextToday')
                                : t('studentPage.home.nextOn', { date: formatDay(next.date, language) })}
                        </p>
                        <a className="spl-secondary" href="#spl-learn">{t('studentPage.home.seeMyWords')}</a>
                    </>
                ) : (
                    <p className="spl-muted">{t('studentPage.home.noWordsToLearn')}</p>
                )}
            </section>
        </>
    );
};

const LearnWords = ({ words, audio, t, language }) => (
    <section id="spl-learn" className="spl-section" aria-labelledby="spl-learn-title" tabIndex={-1}>
        <h2 id="spl-learn-title">{t('studentPage.learn.title')}</h2>
        <p className="spl-muted spl-section__line">{t('studentPage.learn.line')}</p>
        <ul className="spl-learn">
            {words.map((entry) => (
                <li key={entry.key} className="spl-learn__card">
                    <span className={`spl-due${entry.now ? ' is-now' : ''}`}>
                        {entry.now ? t('studentPage.learn.today') : formatDay(entry.date, language)}
                    </span>
                    <strong className="spl-learn__word" dir="ltr" lang="en">{entry.word}</strong>
                    {entry.meaning ? <span className="spl-learn__meaning" dir="auto">{entry.meaning}</span> : <span className="spl-learn__meaning" />}
                    <SpellingWordAudio
                        word={entry.word}
                        disabled={audio.audioPlaying}
                        playingKey={audio.playingKey}
                        onPlay={audio.playWordAccent}
                        wide
                    />
                </li>
            ))}
        </ul>
    </section>
);

const PastTestName = ({ row, t }) => {
    const grade = row.grade === 'KG'
        ? t('studentPage.past.kgWords')
        : row.grade
            ? t('studentPage.past.gradeWords', { grade: String(row.grade).replace(/^G/, '') })
            : row.quiz ? t('studentPage.past.retestQuiz') : t('studentPage.past.spellingTest');
    return row.week ? t('studentPage.past.withWeek', { name: grade, week: row.week }) : grade;
};

const PastTests = ({ history, onSeeWords, t, language }) => {
    const [shown, setShown] = useState(PAST_STEP);
    const rows = pastTests(history).map((entry) => ({ entry, row: pastTest(entry) }));
    return (
        <section className="spl-section" aria-labelledby="spl-past-title">
            <h2 id="spl-past-title">{t('studentPage.past.title')}</h2>
            {rows.length === 0 ? (
                <p className="spl-muted spl-section__line">{t('studentPage.past.none')}</p>
            ) : (
                <>
                    <ul className="spl-past">
                        {rows.slice(0, shown).map(({ entry, row }) => {
                            const date = formatDay(row.date, language);
                            return (
                                <li key={row.key} className="spl-past__row">
                                    <div className="spl-past__name">
                                        <p className="spl-strong">
                                            <PastTestName row={row} t={t} />
                                            {row.quiz && (
                                                <span className="spl-tag">{t('studentPage.past.quizScore', { score: row.quizScore ?? 0 })}</span>
                                            )}
                                        </p>
                                        <p className="spl-muted spl-small">{date}</p>
                                    </div>
                                    <div className="spl-past__score">
                                        <div className="spl-split" aria-hidden="true">
                                            {row.right > 0 && <span className="is-right" style={{ flexGrow: row.right }} />}
                                            {row.wrong + row.skipped > 0 && <span className="is-wrong" style={{ flexGrow: row.wrong + row.skipped }} />}
                                            {row.right + row.wrong + row.skipped === 0 && <span className="is-empty" />}
                                        </div>
                                        <p className="spl-split__words">
                                            <span className="spl-ink-right">{t('studentPage.past.right', { count: row.right })}</span>
                                            <span className="spl-ink-wrong">{t('studentPage.past.wrong', { count: row.wrong })}</span>
                                        </p>
                                        {row.skipped > 0 && <p className="spl-muted spl-small">{t('studentPage.past.skipped', { count: row.skipped })}</p>}
                                    </div>
                                    <button
                                        type="button"
                                        className="spl-link"
                                        onClick={() => onSeeWords(entry)}
                                        aria-label={t('studentPage.past.seeWordsFrom', { date })}
                                    >
                                        {t('studentPage.past.seeWords')}
                                    </button>
                                </li>
                            );
                        })}
                    </ul>
                    {rows.length > shown && (
                        <button type="button" className="spl-secondary spl-secondary--auto" onClick={() => setShown((value) => value + PAST_STEP)}>
                            {t('studentPage.past.showMore')}
                        </button>
                    )}
                </>
            )}
        </section>
    );
};

/**
 * Spelling home: the open test (or "No test right now"), the words to learn,
 * and the past tests.
 */
const SpellingHome = ({ session, retests, history, onGoOn, onLookForTest, checking, notices, onSeeWords, audio, t, language }) => {
    const open = isTestOpen(session);
    const learnWords = showWordsToLearn(session) ? wordsToLearn(retests) : [];
    return (
        <div className="spl-home">
            <div className={`spl-hero${open && isGradedQuiz(session) ? ' is-quiz' : ''}`}>
                <NightScene />
                {open
                    ? <OpenTest session={session} onGoOn={onGoOn} t={t} />
                    : <NoTest learnWords={learnWords} onLookForTest={onLookForTest} checking={checking} t={t} language={language} />}
            </div>
            <div className="spl-home__body">
                {notices}
                {learnWords.length > 0 && <LearnWords words={learnWords} audio={audio} t={t} language={language} />}
                <PastTests history={history} onSeeWords={onSeeWords} t={t} language={language} />
            </div>
        </div>
    );
};

export default SpellingHome;
