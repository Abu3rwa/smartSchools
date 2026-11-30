import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  HiOutlineAcademicCap,
  HiOutlineArrowLeft,
  HiOutlineBadgeCheck,
  HiOutlineCamera,
  HiOutlineChatAlt2,
  HiOutlineChevronRight,
  HiOutlineClock,
  HiOutlineLightBulb,
  HiOutlineLightningBolt,
  HiOutlineLockClosed,
  HiOutlineMenu,
  HiOutlineMicrophone,
  HiOutlinePause,
  HiOutlinePhotograph,
  HiOutlineRefresh,
  HiOutlineSparkles,
  HiOutlineX
} from 'react-icons/hi';
import { useTutorPage } from './useTutorPage.js';
import HomeworkChat from './homework/HomeworkFlow.jsx';
import { formatSourceDate } from './homework/homeworkState.js';
import tutorService from '../../../services/tutorService.js';
import './TutorPage.css';

const ACCESS_ICON = {
  school_off: HiOutlineLockClosed,
  class_locked: HiOutlineLockClosed,
  class_paused: HiOutlinePause,
  wallet_paused: HiOutlinePause
};

const LessonRow = ({ lesson, active, onPick }) => (
  <button
    type="button"
    className={`tt-lesson${active ? ' is-active' : ''}`}
    onClick={() => onPick(lesson.id)}
  >
    <span className="tt-lesson-num">{lesson.lessonNumber}</span>
    <span className="tt-lesson-title">{lesson.title}</span>
    {active && <HiOutlineBadgeCheck size={16} aria-hidden="true" />}
  </button>
);

export default function TutorPage() {
  const { t } = useTranslation(['tutor']);
  const {
    home,
    homework,
    loading,
    subjectId,
    subjectLoading,
    messages,
    practiceSets,
    asking,
    error,
    practice,
    practiceResult,
    practiceBusy,
    chooseSubject,
    ask,
    startPractice,
    submitPractice,
    clearPractice,
    syncBalance,
    reload
  } = useTutorPage();

  const [draft, setDraft] = useState('');
  const [lessonId, setLessonId] = useState(null);
  const [railOpen, setRailOpen] = useState(false);
  const [attachOpen, setAttachOpen] = useState(false);
  const [pendingPhoto, setPendingPhoto] = useState(null);
  const [lessonPickerOpen, setLessonPickerOpen] = useState(false);
  const [pendingLesson, setPendingLesson] = useState(null);
  const [uploadsUsed, setUploadsUsed] = useState(0);
  const [answers, setAnswers] = useState({});
  const pickLesson = (id) => { setLessonId(id); setRailOpen(false); };
  const threadRef = useRef(null);
  const inputRef = useRef(null);
  const attachRef = useRef(null);
  const takeRef = useRef(null);
  const chooseRef = useRef(null);

  useEffect(() => {
    if (threadRef.current) threadRef.current.scrollTop = threadRef.current.scrollHeight;
  }, [messages.length, asking]);

  const subject = home?.subject || null;
  const credits = home?.wallet?.credits ?? 0;
  const allowed = home?.access?.allowed !== false;
  const canAsk = allowed && credits > 0 && !asking && Boolean(subjectId);
  const AccessIcon = ACCESS_ICON[home?.access?.reason] || HiOutlineSparkles;

  // The photo helper lives in this chat: the composer opens it, the flow's own
  // steps take over until the child leaves or a read fails.
  const homeworkOn = homework?.enabled === true;
  const readCost = Number(homework?.readCost) || 2;
  const uploadsLeft = homeworkOn
    ? Math.max(0, Number(homework?.uploadsLeftToday ?? 0) - uploadsUsed)
    : 0;
  const photoBlocked = uploadsLeft <= 0 || credits < readCost;
  const attachable = homeworkOn && allowed;

  useEffect(() => {
    if (!attachOpen) return undefined;
    const closeOnOutside = (event) => {
      if (!attachRef.current?.contains(event.target)) setAttachOpen(false);
    };
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') setAttachOpen(false);
    };
    document.addEventListener('pointerdown', closeOnOutside);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [attachOpen]);

  const beginPhoto = (file) => {
    if (!file) return;
    setAttachOpen(false);
    setPendingPhoto({ file, key: Date.now() });
  };

  const onPaste = (event) => {
    if (!attachable || photoBlocked) return;
    const item = Array.from(event.clipboardData?.items || [])
      .find((entry) => String(entry.type || '').startsWith('image/'));
    const file = item?.getAsFile?.();
    if (!file) return;
    event.preventDefault();
    beginPhoto(file);
  };

  const lastPractice = useMemo(
    () => practiceSets.find((set) => set.status === 'submitted'),
    [practiceSets]
  );

  // When the tutor is waiting on the student, the box asks for a try, not a new question.
  const waitingOnStudent = useMemo(() => {
    const lastTutor = [...messages].reverse().find((message) => message.role === 'tutor');
    return lastTutor?.stage === 'prompt' || lastTutor?.stage === 'hint' ? lastTutor.stage : '';
  }, [messages]);

  const placeholder = credits === 0
    ? t('tutor:composer.noCredit')
    : waitingOnStudent
      ? t(`tutor:composer.${waitingOnStudent === 'hint' ? 'hintReply' : 'tryReply'}`)
      : t('tutor:composer.placeholder', { subject: subject?.name || '' });

  // While the tutor waits on a try, the composer says so and the button names the act.
  const turnCue = asking ? '' : waitingOnStudent;

  // The box grows with the answer up to about five lines, then scrolls.
  useEffect(() => {
    const element = inputRef.current;
    if (!element) return;
    element.style.height = 'auto';
    element.style.height = `${Math.min(element.scrollHeight, 132)}px`;
  }, [draft]);

  const send = async () => {
    const text = draft.trim();
    if (!text || !canAsk) return;
    setDraft('');
    await ask(text, lessonId);
    inputRef.current?.focus();
  };

  const onKeyDown = (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      send();
    }
  };

  const openPractice = async () => {
    setAnswers({});
    await startPractice(lessonId);
  };

  const answer = (index, choice) => setAnswers((current) => ({ ...current, [index]: choice }));

  const allAnswered = practice
    ? practice.questions.every((question) => Number.isInteger(answers[question.index]))
    : false;

  if (loading) {
    return (
      <div className="tt-page tt-loading" aria-live="polite">
        <div className="spinner" />
        <p>{t('tutor:loading')}</p>
      </div>
    );
  }

  if (!home) {
    return (
      <div className="tt-page">
        <div className="tt-blocked">
          <HiOutlineSparkles size={34} aria-hidden="true" />
          <h1>{t('tutor:unavailableTitle')}</h1>
          <p>{error || t('tutor:errors.load')}</p>
          <button type="button" className="btn btn-secondary btn-sm" onClick={reload}>
            <HiOutlineRefresh size={15} aria-hidden="true" />
            {t('tutor:retry')}
          </button>
        </div>
      </div>
    );
  }

  /* Step 1 — the subject decides the whole scope. */
  if (!subjectId) {
    return (
      <div className="tt-page tt-page--home">
        <header className="tt-head tt-head--home">
          <span className="tt-hero-icon" aria-hidden="true"><HiOutlineSparkles size={26} /></span>
          <div className="tt-head-main">
            <h1>{t('tutor:title')}</h1>
            <p className="tt-sub">{t('tutor:subtitle')}</p>
          </div>
          <span className={`tt-chip${credits === 0 ? ' is-empty' : credits <= 3 ? ' is-low' : ''}`}>
            <HiOutlineLightningBolt size={15} aria-hidden="true" />
            {t('tutor:credits.left', { n: credits })}
          </span>
        </header>

        <nav className="tt-modes" aria-label={t('tutor:modes.label')}>
          <Link className="tt-mode is-active" to="/portal/tutor" aria-current="page">
            <span className="tt-mode-icon" aria-hidden="true"><HiOutlineChatAlt2 size={21} /></span>
            <span className="tt-mode-main">
              <strong>{t('tutor:modes.chat')}</strong>
              <span>{t('tutor:modes.chatHint')}</span>
            </span>
            <span className="tt-mode-tag">{t('tutor:modes.current')}</span>
          </Link>
          <Link className="tt-mode" to="/portal/tutor/voice">
            <span className="tt-mode-icon" aria-hidden="true"><HiOutlineMicrophone size={21} /></span>
            <span className="tt-mode-main">
              <strong>{t('tutor:voice.title')}</strong>
              <span>{t('tutor:modes.voiceHint')}</span>
            </span>
            <HiOutlineChevronRight size={17} aria-hidden="true" className="tt-mode-go" />
          </Link>
        </nav>

        {home.access?.allowed === false && (
          <div className="tt-blocked">
            <AccessIcon size={30} aria-hidden="true" />
            <h2>{t('tutor:blocked.title')}</h2>
            <p>{t(`tutor:blocked.${home.access.reason}`, { defaultValue: t('tutor:blocked.default') })}</p>
          </div>
        )}

        {home.access?.allowed !== false && (
          <>
            <section aria-labelledby="tt-subjects-title">
              <h2 id="tt-subjects-title" className="tt-section-title">{t('tutor:pickSubject')}</h2>
              {home.subjects.length === 0 && (
                <div className="tt-empty">
                  <HiOutlineAcademicCap size={32} aria-hidden="true" />
                  <p>{t('tutor:noSubjects')}</p>
                </div>
              )}
              <div className="tt-subjects">
                {home.subjects.map((item, index) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`tt-subject tt-subject--${index % 4}`}
                    onClick={() => chooseSubject(item.id)}
                  >
                    <span className="tt-subject-icon" aria-hidden="true"><HiOutlineAcademicCap size={22} /></span>
                    <span className="tt-subject-name">{item.name}</span>
                    <span className="tt-subject-meta">{t('tutor:lessonCount', { n: item.lessons })}</span>
                    <HiOutlineChevronRight size={16} aria-hidden="true" className="tt-subject-go" />
                  </button>
                ))}
              </div>
            </section>

            {creditLine(home, t)}
            {lastPractice && (
              <p className="tt-last-practice">
                <HiOutlineBadgeCheck size={15} aria-hidden="true" />
                {t('tutor:practice.lastScore', { score: lastPractice.score, total: lastPractice.total })}
              </p>
            )}
          </>
        )}
      </div>
    );
  }

  /* Step 2 — one subject: lessons on the side, conversation in the middle. */
  return (
    <div className="tt-page tt-page--chat">
      <header className="tt-head tt-head--mini">
        <button
          type="button"
          className="tt-back"
          onClick={() => { chooseSubject(''); setLessonId(null); }}
        >
          <HiOutlineArrowLeft size={15} aria-hidden="true" />
          {t('tutor:changeSubject')}
        </button>
        <div className="tt-head-main">
          <h1>{subject?.name || t('tutor:title')}</h1>
        </div>
        <span className={`tt-chip${credits === 0 ? ' is-empty' : credits <= 3 ? ' is-low' : ''}`}>
          <HiOutlineLightningBolt size={15} aria-hidden="true" />
          {t('tutor:credits.left', { n: credits })}
        </span>
        <Link className="btn btn-secondary btn-sm tt-voice-link" to="/portal/tutor/voice">
          <HiOutlineMicrophone size={15} aria-hidden="true" />
          {t('tutor:voice.title')}
        </Link>
        <button type="button" className="tt-rail-toggle" onClick={() => setRailOpen(true)}>
          <HiOutlineMenu size={16} aria-hidden="true" />
          {t('tutor:lessonsTitle')}
        </button>
      </header>

      <div className="tt-body">
        <section className="tt-chat" aria-label={t('tutor:chatTitle')}>
          <input
            ref={takeRef}
            type="file"
            accept="image/*"
            capture="environment"
            hidden
            onChange={(event) => { beginPhoto(event.target.files?.[0]); event.target.value = ''; }}
          />
          <input
            ref={chooseRef}
            type="file"
            accept="image/*"
            hidden
            onChange={(event) => { beginPhoto(event.target.files?.[0]); event.target.value = ''; }}
          />
          {pendingPhoto ? (
            <HomeworkChat
              key={pendingPhoto.key}
              initialFile={pendingPhoto.file}
              initialHome={homework}
              subjectId={subjectId}
              onExit={() => setPendingPhoto(null)}
              onPickAnother={() => chooseRef.current?.click()}
              onBalance={syncBalance}
              onRead={() => setUploadsUsed((count) => count + 1)}
            />
          ) : pendingLesson ? (
            <HomeworkChat
              key={`lesson-${pendingLesson.id}`}
              initialLesson={pendingLesson}
              initialHome={homework}
              onExit={() => setPendingLesson(null)}
              onBalance={syncBalance}
            />
          ) : lessonPickerOpen ? (
            <LessonPicker
              onPick={(lesson) => { setLessonPickerOpen(false); setPendingLesson(lesson); }}
              onClose={() => setLessonPickerOpen(false)}
            />
          ) : (
            <>
          <div className="tt-thread" ref={threadRef}>
            {home.access?.allowed === false && (
              <div className="tt-blocked tt-blocked--inline">
                <AccessIcon size={22} aria-hidden="true" />
                <div>
                  <strong>{t('tutor:blocked.title')}</strong>
                  <p>{t(`tutor:blocked.${home.access.reason}`, { defaultValue: t('tutor:blocked.default') })}</p>
                </div>
              </div>
            )}
            {messages.length === 0 && !practice && (
              <div className="tt-hello">
                <span className="tt-hello-icon" aria-hidden="true"><HiOutlineChatAlt2 size={22} /></span>
                <h2>{t('tutor:hello.title', { subject: subject?.name || '' })}</h2>
                <p>{t('tutor:hello.body')}</p>
                <ol className="tt-steps">
                  {['one', 'two', 'three'].map((key) => (
                    <li key={key}>{t(`tutor:hello.steps.${key}`)}</li>
                  ))}
                </ol>
                <div className="tt-prompts">
                  {['askExplain', 'askExample', 'askCheck'].map((key) => (
                    <button key={key} type="button" onClick={() => { setDraft(t(`tutor:hello.prompts.${key}`)); inputRef.current?.focus(); }}>
                      {t(`tutor:hello.prompts.${key}`)}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((message) => (
              <article key={message.id} className={`tt-msg is-${message.role}`}>
                {message.role === 'tutor' && (
                  <span className="tt-avatar" aria-hidden="true"><HiOutlineSparkles size={18} /></span>
                )}
                <div className="tt-msg-body">
                  {message.role === 'student' && <span className="tt-msg-by">{t('tutor:you')}</span>}
                  {message.role === 'tutor' && message.stage && message.stage !== 'answer' && (
                    <span className={`tt-stage is-${message.stage}`}>{t(`tutor:stage.${message.stage}`)}</span>
                  )}
                  <div className="tt-bubble">
                    {message.text.split(/\n{2,}/).map((paragraph, index) => (
                      <p key={index}>{paragraph}</p>
                    ))}
                  </div>
                  {message.role === 'tutor' && message.lessons?.length > 0 && (
                    <p className="tt-source">
                      {t('tutor:answeredFrom')}
                      {message.lessons.map((lesson) => lesson.label).join(' · ')}
                    </p>
                  )}
                </div>
              </article>
            ))}

            {asking && (
              <article className="tt-msg is-tutor">
                <span className="tt-avatar" aria-hidden="true"><HiOutlineSparkles size={18} /></span>
                <div className="tt-bubble tt-typing" aria-live="polite">
                  <span /><span /><span />
                  <em>{t('tutor:thinking')}</em>
                </div>
              </article>
            )}

            {practice && (
              <div className="tt-practice-card">
                <header>
                  <div>
                    <h3>{practiceResult ? t('tutor:practice.resultTitle') : t('tutor:practice.title')}</h3>
                    <p>
                      {practiceResult
                        ? t('tutor:practice.resultLine', { score: practiceResult.score, total: practiceResult.total })
                        : t('tutor:practice.intro')}
                    </p>
                  </div>
                  <button type="button" className="tt-close" onClick={clearPractice} aria-label={t('tutor:practice.close')}>×</button>
                </header>

                {practice.questions.map((question) => {
                  const chosen = answers[question.index];
                  const settled = Boolean(practiceResult);
                  const mine = practiceResult?.questions?.[question.index];
                  return (
                    <fieldset key={question.index} className="tt-question">
                      <legend>{t('tutor:practice.question', { n: question.index + 1 })}</legend>
                      <p className="tt-question-text">{question.question}</p>
                      <div className="tt-options">
                        {question.options.map((option, optionIndex) => {
                          const isMine = settled ? mine?.choiceIndex === optionIndex : chosen === optionIndex;
                          const isKey = settled && mine?.correctIndex === optionIndex;
                          return (
                            <label
                              key={optionIndex}
                              className={`tt-option${isMine ? ' is-chosen' : ''}${isKey ? ' is-correct' : ''}`}
                            >
                              <input
                                type="radio"
                                name={`q-${question.index}`}
                                value={optionIndex}
                                checked={isMine}
                                disabled={settled}
                                onChange={() => answer(question.index, optionIndex)}
                              />
                              <span>{option}</span>
                            </label>
                          );
                        })}
                      </div>
                      {settled && mine?.explanation && (
                        <p className="tt-explain">{mine.explanation}</p>
                      )}
                    </fieldset>
                  );
                })}

                {!practiceResult && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm tt-submit"
                    disabled={!allAnswered || practiceBusy}
                    onClick={() => submitPractice(practice.questions.map((question) => answers[question.index]))}
                  >
                    {practiceBusy ? t('tutor:practice.checking') : t('tutor:practice.submit')}
                  </button>
                )}
                {practiceResult && (
                  <p className="tt-practice-done">
                    <HiOutlineBadgeCheck size={15} aria-hidden="true" />
                    {t('tutor:practice.done')}
                  </p>
                )}
              </div>
            )}
          </div>

          {error && <p className="tt-error" role="alert">{error}</p>}

          {allowed && (
            <div className={`tt-composer${turnCue ? ' is-turn' : ''}`}>
              {credits === 0 ? (
                <p className="tt-composer-cue is-muted">
                  <HiOutlineClock size={14} aria-hidden="true" />
                  {t('tutor:composer.noCredit')}
                </p>
              ) : turnCue ? (
                <p className="tt-composer-cue">
                  <HiOutlineLightBulb size={14} aria-hidden="true" />
                  {t(turnCue === 'hint' ? 'tutor:composer.turnHint' : 'tutor:composer.turnPrompt')}
                </p>
              ) : null}
              <div className="tt-composer-row">
                {attachable && (
                  <div className="tt-attach" ref={attachRef}>
                    <button
                      type="button"
                      className="tt-attach-btn"
                      aria-label={t('tutor:homework.attachPhoto')}
                      aria-haspopup="menu"
                      aria-expanded={attachOpen}
                      onClick={() => setAttachOpen((open) => !open)}
                    >
                      <HiOutlineCamera size={19} aria-hidden="true" />
                    </button>
                    {attachOpen && (
                      <div className="tt-attach-menu" role="menu" aria-label={t('tutor:homework.attachPhoto')}>
                        <p className="tt-attach-title">{t('tutor:homework.attachTitle')}</p>
                        <button
                          type="button"
                          role="menuitem"
                          disabled={photoBlocked}
                          onClick={() => takeRef.current?.click()}
                        >
                          <HiOutlineCamera size={16} aria-hidden="true" />
                          {t('tutor:homework.takePhoto')}
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          disabled={photoBlocked}
                          onClick={() => chooseRef.current?.click()}
                        >
                          <HiOutlinePhotograph size={16} aria-hidden="true" />
                          {t('tutor:homework.choosePhoto')}
                        </button>
                        {homework?.lessonsEnabled === true && (
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => { setAttachOpen(false); setLessonPickerOpen(true); }}
                          >
                            <HiOutlineAcademicCap size={16} aria-hidden="true" />
                            {t('tutor:homework.attachLesson')}
                          </button>
                        )}
                        <p className="tt-attach-facts">{t('tutor:homework.readCost', { n: readCost })}</p>
                        <p className="tt-attach-facts">{t('tutor:homework.uploadsLeft', { n: uploadsLeft })}</p>
                        {uploadsLeft <= 0 && (
                          <p className="tt-attach-warn">{t('tutor:homework.errors.dailyLimit')}</p>
                        )}
                        {uploadsLeft > 0 && credits < readCost && (
                          <p className="tt-attach-warn">{t('tutor:homework.errors.noCredit')}</p>
                        )}
                        <p className="tt-attach-hint">{t('tutor:homework.pasteHint')}</p>
                      </div>
                    )}
                  </div>
                )}
                <textarea
                  ref={inputRef}
                  value={draft}
                  rows={2}
                  maxLength={1500}
                  placeholder={placeholder}
                  disabled={credits === 0 || asking}
                  onChange={(event) => setDraft(event.target.value)}
                  onKeyDown={onKeyDown}
                  onPaste={onPaste}
                  aria-label={placeholder}
                />
                <button type="button" className="btn btn-primary btn-sm" onClick={send} disabled={!canAsk || !draft.trim()}>
                  {asking
                    ? t('tutor:composer.sending')
                    : turnCue
                      ? t('tutor:composer.sendTry')
                      : t('tutor:composer.send')}
                </button>
              </div>
            </div>
          )}
            </>
          )}
        </section>

        {railOpen && (
          <button
            type="button"
            className="tt-rail-backdrop"
            aria-label={t('tutor:closeLessons')}
            onClick={() => setRailOpen(false)}
          />
        )}
        <aside className={`tt-side${railOpen ? ' is-open' : ''}`} aria-label={t('tutor:lessonsTitle')}>
          <div className="tt-side-drawer-head">
            <h2>{t('tutor:lessonsTitle')}</h2>
            <button
              type="button"
              className="tt-rail-close"
              aria-label={t('tutor:closeLessons')}
              onClick={() => setRailOpen(false)}
            >
              <HiOutlineX size={18} aria-hidden="true" />
            </button>
          </div>
          <div className="tt-side-subject">
            <button
              type="button"
              className="tt-back"
              onClick={() => { chooseSubject(''); setLessonId(null); }}
            >
              <HiOutlineArrowLeft size={15} aria-hidden="true" />
              {t('tutor:changeSubject')}
            </button>
            <h1>{subject?.name || t('tutor:title')}</h1>
            <span className={`tt-chip${credits === 0 ? ' is-empty' : credits <= 3 ? ' is-low' : ''}`}>
              <HiOutlineLightningBolt size={15} aria-hidden="true" />
              {t('tutor:credits.left', { n: credits })}
            </span>
            {(credits === 0 || credits <= 3) && (
              <p className="tt-side-note">
                {credits === 0
                  ? t('tutor:credits.usedAll')
                  : t('tutor:credits.low', { n: credits })}
              </p>
            )}
          </div>

          <div className="tt-side-head">
            <h2>{t('tutor:lessonsTitle')}</h2>
            <button
              type="button"
              className={`tt-all-lessons${lessonId ? '' : ' is-active'}`}
              onClick={() => setLessonId(null)}
            >
              {t('tutor:allLessons')}
            </button>
          </div>
          {subjectLoading && <p className="tt-muted">{t('tutor:loadingLessons')}</p>}
          {!subjectLoading && home.outline?.length === 0 && (
            <p className="tt-muted">{t('tutor:noLessons')}</p>
          )}
          <div className="tt-outline">
            {(home.outline || []).map((unit) => (
              <div key={`${unit.unitNumber ?? 'flat'}`} className="tt-unit">
                {unit.unitNumber != null && (
                  <p className="tt-unit-title">
                    <span>{t('tutor:unit', { n: unit.unitNumber })}</span>
                    {unit.unitTitle}
                  </p>
                )}
                {(unit.lessons || []).map((lesson) => (
                  <LessonRow key={lesson.id} lesson={lesson} active={lessonId === lesson.id} onPick={pickLesson} />
                ))}
                {(unit.chapters || []).map((chapter) => (
                  <div key={`${unit.unitNumber}-${chapter.chapterNumber}`} className="tt-chapter">
                    <p className="tt-chapter-title">
                      <span>{t('tutor:chapter', { n: chapter.chapterNumber })}</span>
                      {chapter.chapterTitle}
                    </p>
                    {(chapter.lessons || []).map((lesson) => (
                      <LessonRow key={lesson.id} lesson={lesson} active={lessonId === lesson.id} onPick={pickLesson} />
                    ))}
                  </div>
                ))}
              </div>
            ))}
          </div>

          {home.practiceEnabled && allowed && (
            <button type="button" className="tt-practice-btn" onClick={openPractice} disabled={practiceBusy || credits === 0}>
              <HiOutlineLightningBolt size={16} aria-hidden="true" />
              {t('tutor:practice.start')}
            </button>
          )}
          {practiceSets.length > 0 && (
            <div className="tt-practice-history">
              <h3>{t('tutor:practice.history')}</h3>
              {practiceSets.slice(0, 4).map((set) => (
                <p key={set.id}>
                  <HiOutlineBadgeCheck size={13} aria-hidden="true" />
                  {set.status === 'submitted'
                    ? t('tutor:practice.scoreLine', { score: set.score, total: set.total })
                    : t('tutor:practice.openSet')}
                </p>
              ))}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

/** The class's finished lessons, newest first; picking one opens its review in the column. */
function LessonPicker({ onPick, onClose }) {
  const { t, i18n } = useTranslation(['tutor']);
  const [lessons, setLessons] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const data = (await tutorService.homeworkLessons())?.data?.data;
        if (active) setLessons(Array.isArray(data?.lessons) ? data.lessons : []);
      } catch {
        if (active) setError(t('tutor:homework.errors.lessonList'));
      }
    })();
    return () => { active = false; };
  }, [t]);

  return (
    <div className="tt-hw">
      <div className="tt-hw-scroll">
        <div className="hw-lessons">
          <header className="hw-block-head">
            <h2>{t('tutor:homework.lessonPicker.title')}</h2>
            <p>{t('tutor:homework.lessonPicker.body')}</p>
          </header>

          {error ? (
            <p className="hw-alert" role="alert">{error}</p>
          ) : lessons === null ? (
            <div className="hw-reading" aria-live="polite">
              <div className="spinner" />
              <p>{t('tutor:homework.lessonPicker.loading')}</p>
            </div>
          ) : lessons.length === 0 ? (
            <p className="hw-thread-empty">{t('tutor:homework.lessonPicker.empty')}</p>
          ) : (
            <div className="hw-lesson-list">
              {lessons.map((lesson) => (
                <button key={lesson.id} type="button" className="hw-lesson" onClick={() => onPick(lesson)}>
                  <span className="hw-lesson-main">
                    <strong dir="auto">{lesson.title}</strong>
                    <span dir="auto">
                      {[lesson.className, formatSourceDate(lesson.endedAt, i18n.language)].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                  <HiOutlineChevronRight size={17} aria-hidden="true" className="hw-problem-go" />
                </button>
              ))}
            </div>
          )}

          <button type="button" className="btn btn-ghost btn-sm hw-new-photo" onClick={onClose}>
            <HiOutlineArrowLeft size={15} aria-hidden="true" />
            {t('tutor:homework.backToChat')}
          </button>
        </div>
      </div>
    </div>
  );
}

function creditLine(home, t) {
  const credits = home.wallet?.credits ?? 0;
  if (credits === 0) {
    return (
      <p className="tt-notice" role="status">
        <HiOutlineClock size={15} aria-hidden="true" />
        {t('tutor:credits.usedAll')}
      </p>
    );
  }
  if (credits <= 3) {
    return (
      <p className="tt-notice is-soft" role="status">
        <HiOutlineLightningBolt size={15} aria-hidden="true" />
        {t('tutor:credits.low', { n: credits })}
      </p>
    );
  }
  return <p className="tt-muted tt-credit-line">{t('tutor:credits.carryOver')}</p>;
}
