import { useCallback, useEffect, useRef, useState } from 'react';
import { Dialog } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { useDispatch, useSelector } from 'react-redux';
import api from '../../config/api';
import {
    fetchSpellingCurrentItem,
    fetchActiveSpellingSession,
    fetchSpellingHistory,
    fetchSpellingRetests,
    selectSpelling,
    submitSpellingAnswer,
    fetchSpellingDictionaryEntry
} from '../../store/slices/spellingSlice';
import { readStoredVoice, storeVoice } from '../../utils/voicePlayback';
import SpellingHome from './spelling/SpellingHome';
import SpellingResults from './spelling/SpellingResults';
import SpellingSessionDetails from './spelling/SpellingSessionDetails';
import SpellingTest from './spelling/SpellingTest';
import pollWhenVisible from './spelling/pollWhenVisible';
import { isTestOpen } from './spelling/spellingStudentModel';
import { canPlayNewWord, initialTestFlow, testFlowReducer, visibleTestItem } from './spelling/spellingTestFlow';
import useSpellingAudio from './spelling/useSpellingAudio';
import '../../components/student/studentPortal.css';
import './spelling/spellingStudent.css';

// While a student waits on "No test right now", the page looks for a test this often.
const WAITING_POLL_MS = 30000;
// During a test the page refreshes the word (a raised hand, a teacher-led step) this often.
const TEST_POLL_MS = 60000;

const Notice = ({ tone = 'info', children, onClose, closeLabel }) => (
    <div className={`spl-notice is-${tone}`} role={tone === 'error' ? 'alert' : 'status'}>
        <span>{children}</span>
        {onClose && (
            <button type="button" className="spl-notice__close" onClick={onClose} aria-label={closeLabel}>×</button>
        )}
    </div>
);

const dictionaryMatches = (entry, word) => Boolean(entry?.word) && entry.word === String(word || '').trim().toLowerCase();

const SpellingStudentPage = () => {
    const dispatch = useDispatch();
    const { t, i18n } = useTranslation('spelling');
    const direction = i18n.dir();
    const language = i18n.language;
    const { history, retests, session, currentItem, error } = useSelector(selectSpelling);
    const [input, setInput] = useState('');
    const [localError, setLocalError] = useState('');
    const [checkingForSession, setCheckingForSession] = useState(false);
    const [sessionCheckMessage, setSessionCheckMessage] = useState('');
    const [selectedHistorySession, setSelectedHistorySession] = useState(null);
    const [practicePassage, setPracticePassage] = useState(null);
    const [passageLoading, setPassageLoading] = useState(false);
    const [dictionaryEntry, setDictionaryEntry] = useState(null);
    const [selectedVoice, setSelectedVoice] = useState(() => readStoredVoice());
    const [sessionViewOpen, setSessionViewOpen] = useState(false);
    const [integrityNotice, setIntegrityNotice] = useState(false);
    const [flow, setFlow] = useState(initialTestFlow);
    const flowRef = useRef(initialTestFlow);
    const audio = useSpellingAudio(t);
    const { speakWord, setVoiceNotice, voiceNotice } = audio;
    const autoPlayedSequence = useRef(null);
    const wasPageHiddenRef = useRef(false);
    const pendingIntegrityEventRef = useRef(null);
    const currentSequenceRef = useRef(null);
    const currentItemRequestsRef = useRef(new Map());
    currentSequenceRef.current = currentItem?.sequence || null;

    // The flow lives in a ref as well, so two quick Checks in one moment see the same step.
    const sendFlow = useCallback((action) => {
        const next = testFlowReducer(flowRef.current, action);
        if (next !== flowRef.current) {
            flowRef.current = next;
            setFlow(next);
        }
        return next;
    }, []);

    const item = visibleTestItem(flow, currentItem);
    const testOpen = isTestOpen(session);

    const loadCurrentItem = useCallback(async (sessionId, forceRefresh = false) => {
        const requests = currentItemRequestsRef.current;
        const existingRequest = requests.get(sessionId);
        if (existingRequest) {
            const result = await existingRequest;
            if (!forceRefresh) return result;
            const requestAfterWait = requests.get(sessionId);
            if (requestAfterWait) return requestAfterWait;
        }

        const request = dispatch(fetchSpellingCurrentItem(sessionId));
        requests.set(sessionId, request);
        try {
            return await request;
        } finally {
            if (requests.get(sessionId) === request) requests.delete(sessionId);
        }
    }, [dispatch]);

    // A new or resumed session opens the test by itself. Closing it is only a
    // view change: the session goes on, and "Go on" opens it again.
    useEffect(() => {
        if (session?._id) setSessionViewOpen(true);
        sendFlow({ type: 'reset' });
        setInput('');
        setVoiceNotice('');
    }, [session?._id, sendFlow, setVoiceNotice]);

    useEffect(() => {
        dispatch(fetchSpellingHistory());
        dispatch(fetchSpellingRetests());
    }, [dispatch]);

    useEffect(() => {
        const joinActiveSession = async () => {
            const result = await dispatch(fetchActiveSpellingSession());
            if (fetchActiveSpellingSession.fulfilled.match(result) && result.payload) {
                await loadCurrentItem(result.payload._id);
            }
        };
        joinActiveSession();
    }, [dispatch, loadCurrentItem]);

    useEffect(() => {
        if (!session?._id || session.status !== 'in-progress') return undefined;
        return pollWhenVisible(() => loadCurrentItem(session._id), TEST_POLL_MS);
    }, [loadCurrentItem, session?._id, session?.status]);

    // "No test right now": look for a test every 30 seconds while the page is
    // visible, and open it when it starts. This stops once a test is open.
    const waitingForTest = !testOpen && !(session && sessionViewOpen);
    useEffect(() => {
        if (!waitingForTest) return undefined;
        return pollWhenVisible(async () => {
            const result = await dispatch(fetchActiveSpellingSession({ preserveExisting: true }));
            if (fetchActiveSpellingSession.fulfilled.match(result) && result.payload?.status === 'in-progress') {
                await loadCurrentItem(result.payload._id);
            }
        }, WAITING_POLL_MS);
    }, [dispatch, loadCurrentItem, waitingForTest]);

    useEffect(() => {
        if (!selectedHistorySession?._id) return;
        const latestSession = history.find((entry) => String(entry._id) === String(selectedHistorySession._id));
        if (latestSession && latestSession.updatedAt !== selectedHistorySession.updatedAt) {
            setSelectedHistorySession(latestSession);
        }
    }, [history, selectedHistorySession]);

    useEffect(() => {
        if (!currentItem?.word || currentItem.audio) return undefined;
        let cancelled = false;
        dispatch(fetchSpellingDictionaryEntry(currentItem.word)).then((result) => {
            if (!cancelled && fetchSpellingDictionaryEntry.fulfilled.match(result)) setDictionaryEntry(result.payload);
        });
        return () => { cancelled = true; };
    }, [currentItem?.word, currentItem?.audio, dispatch]);

    // Leaving the page during a test is recorded for the teacher, and the
    // student is told so when they come back.
    useEffect(() => {
        if (!session?._id || session.status !== 'in-progress') return undefined;
        const sessionId = session._id;

        const postIntegrityEvent = async (event) => {
            pendingIntegrityEventRef.current = event;
            try {
                await api.post(`/spelling/sessions/${sessionId}/integrity-events`, event);
                if (pendingIntegrityEventRef.current?.eventId === event.eventId) pendingIntegrityEventRef.current = null;
            } catch {
                return;
            }
        };

        const handleVisibilityChange = () => {
            if (document.visibilityState === 'hidden') {
                if (wasPageHiddenRef.current) return;
                wasPageHiddenRef.current = true;
                postIntegrityEvent({
                    eventId: crypto.randomUUID(),
                    eventType: 'page_hidden',
                    sequence: currentSequenceRef.current,
                    occurredAt: new Date().toISOString()
                });
                return;
            }

            if (!wasPageHiddenRef.current) return;
            wasPageHiddenRef.current = false;
            setIntegrityNotice(true);
            if (pendingIntegrityEventRef.current) postIntegrityEvent(pendingIntegrityEventRef.current);
        };

        document.addEventListener('visibilitychange', handleVisibilityChange);
        return () => {
            document.removeEventListener('visibilitychange', handleVisibilityChange);
            wasPageHiddenRef.current = false;
            pendingIntegrityEventRef.current = null;
        };
    }, [session?._id, session?.status]);

    // A voice notice is about one word's sound, so the next word clears it.
    useEffect(() => {
        setVoiceNotice('');
    }, [item?.sequence, setVoiceNotice]);

    // Autoplay, when the session has it on, plays a new word once, and never
    // before the student presses "Next word".
    useEffect(() => {
        const dictation = session?.dictationMode;
        if (!dictation?.enabled || !dictation.autoPlayOnShow || !sessionViewOpen) return;
        if (!canPlayNewWord(flow, currentItem)) return;
        if (!currentItem.audio && !dictionaryMatches(dictionaryEntry, currentItem.word)) return;
        if (autoPlayedSequence.current === currentItem.sequence) return;
        autoPlayedSequence.current = currentItem.sequence;
        speakWord(currentItem.word, currentItem.audio, selectedVoice);
    }, [currentItem, dictionaryEntry, flow, selectedVoice, session?.dictationMode, sessionViewOpen, speakWord]);

    const hearWord = () => {
        if (item?.word) speakWord(item.word, item.audio, selectedVoice);
    };

    const selectVoice = (voiceId) => {
        setSelectedVoice(voiceId);
        storeVoice(voiceId);
        setVoiceNotice('');
        if (item?.word) speakWord(item.word, item.audio, voiceId);
    };

    const checkForSessions = async ({ refreshCompleted = false } = {}) => {
        if (checkingForSession) return;
        setCheckingForSession(true);
        setSessionCheckMessage('');
        setLocalError('');
        try {
            const result = await dispatch(fetchActiveSpellingSession({
                preserveExisting: refreshCompleted && session?.status !== 'in-progress'
            }));
            if (fetchActiveSpellingSession.fulfilled.match(result) && result.payload) {
                const isDifferentSession = String(result.payload._id) !== String(session?._id);
                if (!refreshCompleted || isDifferentSession) {
                    await loadCurrentItem(result.payload._id);
                } else {
                    await Promise.all([
                        loadCurrentItem(session._id, true),
                        dispatch(fetchSpellingHistory()),
                        dispatch(fetchSpellingRetests())
                    ]);
                    setSessionCheckMessage(t('sessionDetailsRefreshed'));
                }
            } else if (fetchActiveSpellingSession.rejected.match(result)) {
                setLocalError(result.payload || t('studentPage.errors.check'));
            } else if (refreshCompleted && session?._id) {
                await Promise.all([
                    loadCurrentItem(session._id, true),
                    dispatch(fetchSpellingHistory()),
                    dispatch(fetchSpellingRetests())
                ]);
                setSessionCheckMessage(t('sessionDetailsRefreshed'));
            } else {
                setSessionCheckMessage(t('noSessionAvailable'));
            }
        } finally {
            setCheckingForSession(false);
        }
    };

    const raiseHand = async () => {
        if (!session?._id || !currentItem?.sequence) return;
        setLocalError('');
        try {
            await api.post(`/spelling/sessions/${session._id}/raise-hand`, { sequence: currentItem.sequence });
            await loadCurrentItem(session._id, true);
        } catch (requestError) {
            setLocalError(requestError.response?.data?.message || t('studentPage.errors.hand'));
        }
    };

    // One answer for each word: a second Check, or Enter and a click together, is ignored.
    const checkAnswer = async () => {
        const answeredItem = currentItem;
        const studentInput = input;
        if (!session?._id || !answeredItem?.sequence || !studentInput.trim()) return;
        const before = flowRef.current;
        if (sendFlow({ type: 'submit', sequence: answeredItem.sequence, item: answeredItem }) === before) return;
        setLocalError('');
        const result = await dispatch(submitSpellingAnswer({
            sessionId: session._id,
            sequence: answeredItem.sequence,
            studentInput,
            skipped: false
        }));
        if (submitSpellingAnswer.fulfilled.match(result)) {
            const sessionDone = result.payload.session?.status !== 'in-progress';
            sendFlow({
                type: 'saved',
                checked: {
                    sequence: answeredItem.sequence,
                    item: answeredItem,
                    input: studentInput,
                    correct: Boolean(result.payload.attempt?.correct),
                    skipped: Boolean(result.payload.attempt?.skipped),
                    sessionDone
                }
            });
            setInput('');
            if (sessionDone) {
                dispatch(fetchSpellingHistory());
                dispatch(fetchSpellingRetests());
            }
        } else {
            sendFlow({ type: 'failed' });
            // The server may already have this answer (another tab): go on from the word it gives.
            await loadCurrentItem(session._id, true);
        }
    };

    const goToNextWord = async () => {
        if (flowRef.current.phase !== 'checked') return;
        sendFlow({ type: 'next' });
        if (session?._id && isTestOpen(session)) await loadCurrentItem(session._id, true);
    };

    const stopForNow = () => {
        if (flowRef.current.phase === 'checked') goToNextWord();
        setSessionViewOpen(false);
    };

    const openHistorySession = async (entry) => {
        setSelectedHistorySession(entry);
        dispatch(fetchSpellingHistory());
        setPracticePassage(null);
        setPassageLoading(true);
        try {
            const response = await api.get(`/spelling/sessions/${entry._id}/passage`);
            setPracticePassage(response.data.data);
        } catch {
            setPracticePassage(null);
        } finally {
            setPassageLoading(false);
        }
    };

    // Stored AI clips ride on the session, keyed by the exact word each attempt shows.
    const storedClipAudio = (word) => (session?.pronunciations?.[word] ? { ai: session.pronunciations[word] } : null);

    const closeLabel = t('close');
    const errorNotices = (
        <>
            {error && <Notice tone="error">{error}</Notice>}
            {localError && <Notice tone="error" onClose={() => setLocalError('')} closeLabel={closeLabel}>{localError}</Notice>}
        </>
    );
    const screenOpen = Boolean(session) && sessionViewOpen;
    const showTest = screenOpen && (testOpen || flow.phase !== 'answer');

    return (
        <div className="sp-page sp-headings spl" dir={direction}>
            <SpellingHome
                session={session}
                retests={retests}
                history={history}
                onGoOn={() => setSessionViewOpen(true)}
                onLookForTest={() => checkForSessions()}
                checking={checkingForSession}
                onSeeWords={openHistorySession}
                audio={audio}
                t={t}
                language={language}
                notices={(
                    <>
                        {errorNotices}
                        {sessionCheckMessage && (
                            <Notice onClose={() => setSessionCheckMessage('')} closeLabel={closeLabel}>{sessionCheckMessage}</Notice>
                        )}
                    </>
                )}
            />

            <Dialog
                fullScreen
                open={screenOpen}
                onClose={stopForNow}
                aria-labelledby={showTest ? 'spl-test-title' : undefined}
                aria-label={showTest ? undefined : t('mySpelling')}
                PaperProps={{ className: 'sp-page sp-headings spl spl-screen', dir: direction }}
            >
                {showTest ? (
                    <SpellingTest
                        session={session}
                        item={item}
                        flow={flow}
                        input={input}
                        onInput={setInput}
                        onCheck={checkAnswer}
                        onNext={goToNextWord}
                        onSeeResults={() => sendFlow({ type: 'next' })}
                        onStop={stopForNow}
                        onRaiseHand={raiseHand}
                        onHear={hearWord}
                        selectedVoice={selectedVoice}
                        onSelectVoice={selectVoice}
                        audio={audio}
                        storedClipAudio={storedClipAudio}
                        t={t}
                        notices={(
                            <>
                                {integrityNotice && (
                                    <Notice onClose={() => setIntegrityNotice(false)} closeLabel={closeLabel}>{t('leavingRecordedNotice')}</Notice>
                                )}
                                {errorNotices}
                                {voiceNotice && <Notice>{voiceNotice}</Notice>}
                            </>
                        )}
                    />
                ) : session ? (
                    <SpellingResults
                        session={session}
                        retestsWaiting={retests.length}
                        onFinish={() => setSessionViewOpen(false)}
                        onCheckChanges={() => checkForSessions({ refreshCompleted: true })}
                        checking={checkingForSession}
                        audio={audio}
                        storedClipAudio={storedClipAudio}
                        t={t}
                        notices={(
                            <>
                                {errorNotices}
                                {sessionCheckMessage && (
                                    <Notice onClose={() => setSessionCheckMessage('')} closeLabel={closeLabel}>{sessionCheckMessage}</Notice>
                                )}
                                {voiceNotice && <Notice>{voiceNotice}</Notice>}
                            </>
                        )}
                    />
                ) : null}
            </Dialog>

            <SpellingSessionDetails
                entry={selectedHistorySession}
                passage={practicePassage}
                passageLoading={passageLoading}
                onClose={() => setSelectedHistorySession(null)}
                t={t}
                language={language}
                direction={direction}
            />
        </div>
    );
};

export default SpellingStudentPage;
