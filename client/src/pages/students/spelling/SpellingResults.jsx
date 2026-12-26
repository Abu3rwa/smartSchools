import SpellingAttemptComparison from '../SpellingAttemptComparison';
import SpellingCelebration from '../SpellingCelebration';
import SpellingWordAudio from '../SpellingWordAudio';
import { MarkIcon, SpeakerIcon } from './SpellingIcons';
import { isCelebratoryCompletion } from '../spellingSessionPresentation';
import { isSkippedAttempt, resultLists } from './spellingStudentModel';

/**
 * My results: lanterns when the test ended well (a calm "Session ended" when
 * it did not), then the words to learn with their marked letters, then the
 * words the student knows.
 */
const SpellingResults = ({ session, retestsWaiting, onFinish, onCheckChanges, checking, audio, storedClipAudio, notices, t }) => {
    const lists = resultLists(session);
    // Lanterns only when the test ended well and at least one word is right.
    const celebrate = isCelebratoryCompletion(session) && lists.right > 0;
    const hasSkipped = (session?.attempts || []).some((attempt) => isSkippedAttempt(attempt, session.mode));

    return (
        <div className="spl-results">
            <div className={`spl-results__top${celebrate ? '' : ' is-calm'}`}>
                {celebrate ? (
                    <SpellingCelebration attempts={session.attempts} correctCount={lists.right} />
                ) : (
                    <>
                        <h1>{t('sessionEndedTitle')}</h1>
                        <p>{t('sessionEndedHint')}</p>
                        {lists.total > 0 && <p>{t('studentPage.results.spelled', { right: lists.right, total: lists.total })}</p>}
                    </>
                )}
            </div>
            <div className="spl-results__body">
                {notices}
                {hasSkipped && <p className="spl-note" role="note">{t('teacherWillReviewSkippedWords')}</p>}
                {lists.learn.length > 0 ? (
                    <section aria-labelledby="spl-results-learn">
                        <h2 id="spl-results-learn">{t('studentPage.results.toLearn', { count: lists.learn.length })}</h2>
                        <p className="spl-muted spl-section__line">{t('studentPage.results.toLearnLine')}</p>
                        <ul className="spl-results__learn">
                            {lists.learn.map((entry) => (
                                <li key={entry.key} className={`spl-result is-${entry.state}`}>
                                    <span className="spl-result__words">
                                        {entry.typed ? (
                                            <SpellingAttemptComparison typed={entry.typed} correct={entry.word} size="big" />
                                        ) : (
                                            <>
                                                <bdi className="spl-result__word" dir="ltr">{entry.word}</bdi>
                                                <span className="spl-result__typed">
                                                    {entry.state === 'skipped' ? t('studentPage.state.skipped') : t('studentPage.state.wrong')}
                                                </span>
                                            </>
                                        )}
                                    </span>
                                    <SpellingWordAudio
                                        word={entry.word}
                                        audio={storedClipAudio(entry.word)}
                                        disabled={audio.audioPlaying}
                                        playingKey={audio.playingKey}
                                        onPlay={audio.playWordAccent}
                                    />
                                </li>
                            ))}
                        </ul>
                    </section>
                ) : (
                    lists.total > 0 && <p className="spl-note is-good" role="note">{t('allWordsCorrect')}</p>
                )}
                {lists.known.length > 0 && (
                    <section aria-labelledby="spl-results-known">
                        <h2 id="spl-results-known">{t('studentPage.results.known', { count: lists.known.length })}</h2>
                        <ul className="spl-results__known">
                            {lists.known.map((entry) => (
                                <li key={entry.key}>
                                    <button
                                        type="button"
                                        className="spl-known"
                                        onClick={() => audio.speakWord(entry.word, storedClipAudio(entry.word))}
                                        disabled={audio.audioPlaying}
                                        aria-label={t('studentPage.results.hearWord', { word: entry.word })}
                                    >
                                        <MarkIcon kind="right" />
                                        <bdi dir="ltr">{entry.word}</bdi>
                                        <SpeakerIcon size={18} />
                                    </button>
                                </li>
                            ))}
                        </ul>
                    </section>
                )}
                {retestsWaiting > 0 && <p className="spl-muted">{t('retestsQueued', { value: retestsWaiting })}</p>}
                <div className="spl-results__actions">
                    <button type="button" className="spl-primary spl-primary--big" onClick={onFinish}>{t('studentPage.results.finish')}</button>
                    <button type="button" className="spl-link" onClick={onCheckChanges} disabled={checking} aria-busy={checking || undefined}>
                        {checking ? t('checkingForSessions') : t('studentPage.results.checkChanges')}
                    </button>
                </div>
            </div>
        </div>
    );
};

export default SpellingResults;
