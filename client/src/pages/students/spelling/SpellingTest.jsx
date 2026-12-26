import { useEffect, useRef } from 'react';
import SpellingAttemptComparison from '../SpellingAttemptComparison';
import { SpellingWordBurst } from '../SpellingCelebration';
import SpellingVoicePanel from '../SpellingVoicePanel';
import SpellingWordAudio from '../SpellingWordAudio';
import { MistakeDots } from './SpellingHome';
import { BigSpeakerIcon, HandIcon, MarkIcon } from './SpellingIcons';
import { checkedView, isGradedQuiz, myWords, testProgress } from './spellingStudentModel';

// How long "Next word" waits after Check, so a double Enter does not skip the result.
const NEXT_PAUSE_MS = 700;

// After Check the top still names the word on screen, not the next one.
const TestTop = ({ session, checked, onStop, t }) => {
    const progress = testProgress(session);
    const shownWord = checked ? progress.answered : (progress.kind === 'count' ? progress.current : progress.wordNumber);
    return (
        <div className="spl-test__top">
            <button type="button" className="spl-link" onClick={onStop}>{t('studentPage.test.stop')}</button>
            {progress.kind === 'count' ? (
                <span className="spl-test__count">
                    <span>{t('studentPage.test.wordOf', { current: shownWord, total: progress.total })}</span>
                    <span className="spl-bar" aria-hidden="true">
                        <span style={{ inlineSize: `${progress.total ? (progress.answered / progress.total) * 100 : 0}%` }} />
                    </span>
                </span>
            ) : (
                <>
                    <span>{t('studentPage.test.word', { number: shownWord })}</span>
                    <span className="spl-test__left">
                        <MistakeDots progress={progress} />
                        {t('studentPage.mistakesLeft', { count: progress.left })}
                    </span>
                </>
            )}
        </div>
    );
};

const HelpButton = ({ raised, onRaise, t }) => (
    <button
        type="button"
        className={`spl-help${raised ? ' is-up' : ''}`}
        onClick={raised ? undefined : onRaise}
        aria-pressed={raised}
        aria-disabled={raised || undefined}
    >
        <HandIcon />
        {raised ? t('studentPage.test.handUp') : t('studentPage.test.needHelp')}
    </button>
);

const Feedback = ({ view, checked, t }) => {
    if (!view) return <p className="spl-feedback__line">{t('studentPage.test.listenHint')}</p>;
    if (view.tone === 'saved') {
        return (
            <>
                <MarkIcon kind="saved" size={44} />
                <p className="spl-feedback__line">{t('studentPage.test.saved')}</p>
            </>
        );
    }
    if (view.tone === 'right') {
        return (
            <>
                <span className="spl-feedback__mark">
                    <MarkIcon kind="right" size={44} />
                    <SpellingWordBurst key={checked.sequence} />
                </span>
                <p className="spl-feedback__line">{t('studentPage.test.right')}</p>
            </>
        );
    }
    if (view.tone === 'skipped') {
        return (
            <>
                <MarkIcon kind="skipped" size={44} />
                <div>
                    <p className="spl-feedback__line">{t('studentPage.test.skippedLine')}</p>
                    <bdi className="spl-feedback__word" dir="ltr">{checked.item?.word}</bdi>
                </div>
            </>
        );
    }
    return (
        <>
            <MarkIcon kind="wrong" size={44} />
            <div className="spl-feedback__wrong">
                <p className="spl-feedback__line">{t('studentPage.test.wrong')}</p>
                <SpellingAttemptComparison typed={checked.input} correct={checked.item?.word} size="big" />
            </div>
        </>
    );
};

const MyWords = ({ session, audio, storedClipAudio, t }) => {
    const words = myWords(session);
    const right = words.filter((entry) => entry.state === 'right').length;
    return (
        <aside className="spl-mywords" aria-labelledby="spl-mywords-title">
            <h2 id="spl-mywords-title">{t('studentPage.myWords.title')}</h2>
            <p className="spl-ink-right spl-strong">{t('studentPage.myWords.right', { count: right })}</p>
            {words.length === 0 ? (
                <p className="spl-muted">{t('studentPage.myWords.none')}</p>
            ) : (
                <ul className="spl-mywords__list">
                    {words.map((entry) => (
                        <li key={entry.key} className={`spl-myword is-${entry.state}`}>
                            <MarkIcon kind={entry.state} />
                            <span className="spl-sr">{t(`studentPage.state.${entry.state}`)}</span>
                            <span className="spl-myword__text">
                                <bdi dir="ltr">{entry.word}</bdi>
                                {entry.typed && (
                                    <span className="spl-myword__typed">
                                        {t('studentPage.youWrote')} <bdi dir="ltr">{entry.typed}</bdi>
                                    </span>
                                )}
                                {entry.accepted && <span className="spl-myword__typed">{t('studentPage.myWords.accepted')}</span>}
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
            )}
        </aside>
    );
};

/**
 * The test: hear the word, read its meaning, type it, Check. After Check the
 * student stays on the word, sees the result, and presses "Next word".
 */
const SpellingTest = ({
    session,
    item,
    flow,
    input,
    onInput,
    onCheck,
    onNext,
    onSeeResults,
    onStop,
    onRaiseHand,
    onHear,
    selectedVoice,
    onSelectVoice,
    audio,
    storedClipAudio,
    notices,
    t
}) => {
    const inputRef = useRef(null);
    const nextRef = useRef(null);
    const checked = flow.phase === 'checked' ? flow.checked : null;
    const view = checkedView({ session, checked });
    const quiz = isGradedQuiz(session);
    const teacherLed = session?.mode === 'teacher-led';
    const saving = flow.phase === 'saving';
    const sequence = item?.sequence;

    // A new word puts the cursor in the answer box; a checked word puts it on "Next word".
    useEffect(() => {
        if (flow.phase === 'answer' && sequence) inputRef.current?.focus();
    }, [flow.phase, sequence]);
    // A quick second Enter right after Check must not skip the result, so
    // "Next word" waits a moment before it works.
    const checkedAtRef = useRef(0);
    useEffect(() => {
        if (flow.phase !== 'checked') return;
        checkedAtRef.current = Date.now();
        nextRef.current?.focus();
    }, [flow.phase]);
    const afterPause = (action) => () => {
        if (Date.now() - checkedAtRef.current < NEXT_PAUSE_MS) return;
        action();
    };

    const tone = view?.tone || 'none';
    const finished = Boolean(checked?.sessionDone);
    const submit = (event) => {
        event.preventDefault();
        if (flow.phase === 'answer') onCheck();
    };
    // A held Enter key from the answer box must not also press "Next word".
    const holdGuard = (event) => {
        if (event.repeat) event.preventDefault();
    };

    return (
        <div className={`spl-test${quiz ? ' is-single' : ''}`}>
            <section className="spl-test__main" aria-labelledby="spl-test-title">
                <form className="spl-test__form" onSubmit={submit} noValidate>
                    <div className="spl-test__body">
                        <TestTop session={session} checked={Boolean(checked)} onStop={onStop} t={t} />
                        {notices}
                        {teacherLed ? (
                            <div className="spl-teacher-led">
                                <h1 id="spl-test-title">{t('studentPage.test.teacherLedTitle')}</h1>
                                <p className="spl-muted">{t('studentPage.test.teacherLedLine')}</p>
                                {item?.sequence && <HelpButton raised={Boolean(item.handRaised)} onRaise={onRaiseHand} t={t} />}
                            </div>
                        ) : item ? (
                            <>
                                <div className="spl-hear">
                                    <button
                                        type="button"
                                        className={`spl-hear__button${audio.audioPlaying ? ' is-playing' : ''}`}
                                        onClick={onHear}
                                        aria-label={t('studentPage.test.hear')}
                                    >
                                        <BigSpeakerIcon />
                                    </button>
                                    <div className="spl-hear__text">
                                        <h1 id="spl-test-title">{t('studentPage.test.hear')}</h1>
                                        <SpellingVoicePanel
                                            audio={item.audio}
                                            selectedVoice={selectedVoice}
                                            disabled={false}
                                            onSelectVoice={onSelectVoice}
                                            onPlayExample={audio.playExample}
                                        />
                                    </div>
                                    {flow.phase === 'answer' && (
                                        <HelpButton raised={Boolean(item.handRaised)} onRaise={onRaiseHand} t={t} />
                                    )}
                                </div>
                                {(item.definition || item.category) && (
                                    <div className="spl-meaning">
                                        <p className="spl-meaning__label">
                                            {item.definition ? t('studentPage.test.meaning') : t('category')}
                                            {item.category && <span className="spl-meaning__tag" dir="auto">{item.category}</span>}
                                        </p>
                                        {item.definition && <p className="spl-meaning__text" dir="auto">{item.definition}</p>}
                                    </div>
                                )}
                                <label className="spl-answer">
                                    <span>{t('studentPage.test.typeWord')}</span>
                                    <input
                                        ref={inputRef}
                                        className={`spl-answer__box is-${tone}`}
                                        type="text"
                                        name="spelling-answer"
                                        value={checked ? checked.input : input}
                                        onChange={(event) => onInput(event.target.value)}
                                        disabled={flow.phase !== 'answer'}
                                        autoComplete="off"
                                        autoCorrect="off"
                                        autoCapitalize="none"
                                        spellCheck={false}
                                        dir="ltr"
                                        lang="en"
                                        aria-describedby="spl-answer-hint"
                                        onPaste={(event) => event.preventDefault()}
                                        onDrop={(event) => event.preventDefault()}
                                        onContextMenu={(event) => event.preventDefault()}
                                    />
                                    <span id="spl-answer-hint" className="spl-sr">{t('pasteBlockedHint')}</span>
                                </label>
                            </>
                        ) : (
                            <p className="spl-loading" role="status">
                                <span className="spl-spinner" aria-hidden="true" />
                                {t('loadingNextWord')}
                            </p>
                        )}
                    </div>
                    {!teacherLed && (
                        <footer className={`spl-feedback is-${tone}`}>
                            <div className="spl-feedback__body" aria-live="polite">
                                {item && <Feedback view={view} checked={checked} t={t} />}
                            </div>
                            {checked && finished ? (
                                <button ref={nextRef} type="button" className="spl-primary spl-primary--act" onClick={afterPause(onSeeResults)} onKeyDown={holdGuard}>
                                    {t('studentPage.test.seeResults')}
                                </button>
                            ) : checked ? (
                                <button ref={nextRef} type="button" className="spl-primary spl-primary--act" onClick={afterPause(onNext)} onKeyDown={holdGuard}>
                                    {t('studentPage.test.next')}
                                </button>
                            ) : (
                                <button
                                    type="submit"
                                    className="spl-primary spl-primary--act"
                                    disabled={!item || saving || !input.trim()}
                                    aria-busy={saving || undefined}
                                >
                                    {saving ? t('studentPage.test.checking') : t('studentPage.test.check')}
                                </button>
                            )}
                        </footer>
                    )}
                </form>
            </section>
            {!quiz && <MyWords session={session} audio={audio} storedClipAudio={storedClipAudio} t={t} />}
        </div>
    );
};

export default SpellingTest;
