import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';
import { HiCheck, HiChevronLeft, HiLockClosed } from 'react-icons/hi';
import { selectUser } from '../../../../store/slices/authSlice';
import { planAudio, playChain, speakText } from '../../../../utils/vocabAudio.js';
import { readStoredVoice } from '../../../../utils/voicePlayback.js';
import { arrowAction, bookDirection, isArabicLanguage, swipeDirection } from '../ReadingViewPage/book/bookDirection.js';
import { buildQuestionSteps, summarizeSteps } from '../ReadingViewPage/book/questionSteps.js';
import {
  readLastPage,
  readReadingPlace,
  readTextSize,
  writeReadingPlace,
  writeTextSize,
} from '../ReadingViewPage/book/readingBookStorage.js';
import { useReadingViewData } from '../ReadingViewPage/hooks/useReadingViewData.js';
import { speechLang } from '../ReadingViewPage/readAloud.js';
import { requiredReadSeconds } from '../ReadingViewPage/readingGate.js';
import { buildReadingLevels, findLevelIndex, mergeVocabulary } from '../ReadingViewPage/readingPresentation.js';
import CheckPanel from './CheckPanel.jsx';
import { LockPanel } from './QuestionParts.jsx';
import ReadPanel from './ReadPanel.jsx';
import ResultPanel from './ResultPanel.jsx';
import ReviewPanel from './ReviewPanel.jsx';
import StoryPage from './StoryPage.jsx';
import ThinkPanel from './ThinkPanel.jsx';
import { cleanTextSize, gateProgress, lockedSteps, nextStep, previousStep, storySteps } from './storySteps.js';
import {
  pageIndexOf,
  placeInLevel,
  placeOfPage,
  restoredPageIndex,
  storyParagraphs,
  withVocabulary,
  wordsOnPage,
} from './storyText.js';
import { useStoryListening } from './useStoryListening.js';
import { useStoryPages } from './useStoryPages.js';
import '../../../../components/student/studentPortal.css';
import '../readingTheme.css';
import './ReadingStory.css';

const inOrder = (questions) => [...questions].sort((a, b) => (a.order || 0) - (b.order || 0));

const StoryMessage = ({ title, children }) => {
  const { t } = useTranslation(['reading']);
  return (
    <div className="sp-page sp-headings rd-page rs-screen rs-screen--message">
      <h1>{title}</h1>
      {children}
      <Link className="rs-button rs-button--main" to="/portal/reading">{t('reading:story.backToMine')}</Link>
    </div>
  );
};

const ReadingStory = ({ textId, assignmentId: routeAssignmentId }) => {
  const { t, i18n } = useTranslation(['reading']);
  const user = useSelector(selectUser);
  const studentId = user?._id || user?.id || '';
  const [urlParams, setUrlParams] = useSearchParams();
  const data = useReadingViewData({ textId, assignmentId: routeAssignmentId });
  const { content, assignmentId, quizSubmitted: submitted, questionState } = data;

  const [chosenStep, setChosenStep] = useState(null);
  const [chosenLevel, setChosenLevel] = useState(null);
  const [place, setPlace] = useState(null);
  const [word, setWord] = useState(null);
  const [reachedEnd, setReachedEnd] = useState(false);
  const [textSize, setTextSize] = useState(() => cleanTextSize(readTextSize()));
  const [thinkIndex, setThinkIndex] = useState(0);
  const [checkIndex, setCheckIndex] = useState(0);
  const [reviewing, setReviewing] = useState(false);
  const restored = useRef(false);
  const swipeStart = useRef(null);
  const wordSound = useRef(null);
  const panelRef = useRef(null);

  // The story
  const levels = useMemo(() => (content ? buildReadingLevels(content) : []), [content]);
  const recommended = findLevelIndex(levels, content?.targetLevel);
  const levelParam = Number(urlParams.get('level'));
  const levelFromUrl = Number.isFinite(levelParam)
    ? levels.findIndex((item) => Number(item?.targetLevel) === levelParam)
    : -1;
  useEffect(() => {
    if (!levels.length || !Number.isFinite(levelParam) || levelFromUrl >= 0) return;
    const fallback = levels[recommended]?.targetLevel ?? levels[0]?.targetLevel;
    if (fallback === null || fallback === undefined) return;
    setUrlParams((current) => {
      const next = new URLSearchParams(current);
      if (assignmentId) next.set('assignmentId', assignmentId);
      next.set('level', String(fallback));
      return next;
    }, { replace: true });
  }, [levels, levelParam, levelFromUrl, recommended, assignmentId, setUrlParams]);
  const activeLevelIndex = levelFromUrl >= 0 ? levelFromUrl : chosenLevel;
  const levelIndex = Math.min(activeLevelIndex ?? recommended, Math.max(0, levels.length - 1));
  const level = levels[levelIndex];
  const paragraphs = useMemo(() => withVocabulary(
    storyParagraphs(level),
    // Levels a teacher wrote arrive with their own full word list.
    content?.levelsAreTeacherWritten
      ? level?.vocabularySubstitutions
      : mergeVocabulary(content?.vocabularySubstitutions, level?.vocabularySubstitutions),
  ), [level, content?.vocabularySubstitutions, content?.levelsAreTeacherWritten]);
  const languageCode = content?.text?.language || (i18n.dir() === 'rtl' ? 'ar' : 'en');
  const textDirection = isArabicLanguage(languageCode) ? 'rtl' : 'ltr';
  const direction = bookDirection({ uiLanguage: i18n.language, textLanguage: languageCode });
  const { bodyRef, sheetRef, pages } = useStoryPages({ paragraphs, textSize });
  const pageIndex = pageIndexOf(pages, place);
  const page = pages[pageIndex];
  const words = useMemo(() => wordsOnPage(page), [page]);

  const sound = useStoryListening({
    assignmentId,
    textId: content?.text?._id,
    recorded: content?.fluency?.enabled,
    level,
    languageCode,
  });
  const { stop: stopListening } = sound;
  const stopSounds = useCallback(() => {
    wordSound.current?.cancel();
    wordSound.current = null;
    stopListening();
  }, [stopListening]);
  useEffect(() => () => wordSound.current?.cancel(), []);

  // The questions
  const thinking = useMemo(() => inOrder(data.criticalThinkingQuestions), [data.criticalThinkingQuestions]);
  const quiz = useMemo(() => inOrder(data.comprehensionQuestions), [data.comprehensionQuestions]);
  const answers = useMemo(() => ({ ...data.quizAnswers, ...data.ctAnswers }), [data.quizAnswers, data.ctAnswers]);
  const summary = useMemo(() => summarizeSteps(buildQuestionSteps({ thinking, quiz }), answers), [thinking, quiz, answers]);
  const counts = content?.questionCounts || {};
  const steps = storySteps({
    thinking: Math.max(thinking.length, Number(counts.criticalThinking) || 0),
    quiz: Math.max(quiz.length, Number(counts.comprehension) || 0),
  });
  const hasQuestions = steps.length > 2;
  const step = steps.includes(chosenStep) ? chosenStep : (submitted ? 'result' : 'read');

  // The reading gate: the server counts the time and makes the decision.
  const gateEnabled = questionState.state === 'locked';
  const progress = gateProgress({
    requiredSeconds: data.gateRequiredSeconds
      ?? requiredReadSeconds(data.readingGate, levels[recommended]?.wordCount),
    elapsedSeconds: data.gateElapsedSeconds,
    reachedEnd,
  });
  const gate = gateEnabled ? { ...progress, finishing: data.gateFinishing } : null;
  const locked = lockedSteps({ gateEnabled, lockScope: data.readingGate?.lockScope });

  useEffect(() => {
    if (!pages.length || restored.current) return;
    restored.current = true;
    if (submitted) return;
    const saved = readReadingPlace(assignmentId, studentId);
    const older = readLastPage(assignmentId);
    const target = restoredPageIndex(saved || (older ? { page: older } : null), pages.length);
    if (target > 0) setPlace(placeOfPage(pages[target]));
  }, [pages, submitted, assignmentId, studentId]);

  useEffect(() => {
    if (!pages.length || !restored.current) return;
    if (pageIndex === pages.length - 1) setReachedEnd(true);
    if (!submitted) writeReadingPlace(assignmentId, studentId, { page: pageIndex + 1, total: pages.length });
  }, [pages, pageIndex, submitted, assignmentId, studentId]);

  const goToStep = useCallback((next) => {
    if (!next) return;
    stopSounds();
    setReviewing(false);
    setChosenStep(next);
    data.flushDraft();
  }, [stopSounds, data]);

  // From a button inside the panel, the button is gone afterwards: move the focus along.
  const moveOn = (next) => {
    goToStep(next);
    requestAnimationFrame(() => {
      panelRef.current?.focus({ preventScroll: true });
      panelRef.current?.scrollIntoView({ block: 'nearest' });
    });
  };

  const turnPage = useCallback((by) => {
    const target = pages[pageIndex + by];
    if (!target) return;
    stopSounds();
    setWord(null);
    setPlace(placeOfPage(target));
  }, [pages, pageIndex, stopSounds]);

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (event.target.closest?.('input, textarea, select, [role="menu"], [role="dialog"]')) return;
      const action = arrowAction(event.key, direction);
      if (!action) return;
      event.preventDefault();
      turnPage(action === 'next' ? 1 : -1);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [direction, turnPage]);

  const onPointerDown = useCallback((event) => {
    swipeStart.current = { x: event.clientX, y: event.clientY };
  }, []);
  const onPointerUp = useCallback((event) => {
    const start = swipeStart.current;
    swipeStart.current = null;
    if (!start) return;
    const turn = swipeDirection({
      dx: event.clientX - start.x,
      dy: event.clientY - start.y,
      direction,
      pointerType: event.pointerType,
    });
    if (turn) turnPage(turn === 'next' ? 1 : -1);
  }, [direction, turnPage]);

  const hearWord = useCallback((item) => {
    stopSounds();
    wordSound.current = playChain({
      urls: planAudio(item.audio, readStoredVoice()),
      text: item.original,
      speak: (text) => speakText(text, speechLang(languageCode)),
    });
  }, [stopSounds, languageCode]);

  const openWord = useCallback((item) => {
    setChosenStep('read');
    setWord(item);
    hearWord(item);
    requestAnimationFrame(() => panelRef.current?.querySelector('.rs-word-card')?.scrollIntoView({ block: 'nearest' }));
  }, [hearWord]);

  const changeTextSize = useCallback((by) => {
    setPlace((current) => current || placeOfPage(page));
    setTextSize((current) => {
      const size = cleanTextSize(current + by);
      writeTextSize(size);
      return size;
    });
  }, [page]);

  const changeLevel = (index) => {
    stopSounds();
    setWord(null);
    setPlace(placeInLevel(placeOfPage(page), paragraphs.length, storyParagraphs(levels[index]).length));
    setChosenLevel(index);
    setUrlParams((current) => {
      const next = new URLSearchParams(current);
      if (assignmentId) next.set('assignmentId', assignmentId);
      const target = levels[index]?.targetLevel;
      if (target === null || target === undefined) next.delete('level');
      else next.set('level', String(target));
      return next;
    }, { replace: true });
  };

  const finishReading = async () => {
    if (await data.handleFinishReading()) moveOn(nextStep(steps, 'read'));
  };

  const submit = async () => {
    if (!summary.canSubmit || data.progressSubmitting) return;
    if (await data.handleQuizSubmit()) moveOn('result');
  };

  // The server says the reading changed under the student, so show what is true now.
  const { submitError, reload } = data;
  useEffect(() => {
    if (['READING_GATE_LOCKED', 'READING_ALREADY_SUBMITTED'].includes(submitError?.code)) reload();
  }, [submitError, reload]);

  if (!content && questionState.state === 'closed') {
    return (
      <StoryMessage title={t('reading:questions.closedTitle')}>
        <p>{t(questionState.reason === 'READING_NOT_PUBLISHED'
          ? 'reading:questions.errors.READING_NOT_PUBLISHED'
          : 'reading:questions.closedReason')}</p>
      </StoryMessage>
    );
  }
  if (!content && data.error) {
    return (
      <StoryMessage title={t('reading:book.chapterLoadFailed')}>
        <button type="button" className="rs-button" onClick={data.reload}>{t('reading:book.retry')}</button>
      </StoryMessage>
    );
  }

  const feedbackFor = (key, question) => data.handleGetFeedback(
    key,
    question,
    paragraphs.map((paragraph) => paragraph.text).join('\n\n'),
  );
  const openQuestion = (index) => {
    setCheckIndex(index);
    moveOn('check');
  };

  const renderQuestions = () => {
    if (questionState.state === 'closed') {
      return <><h2>{t('reading:questions.closedTitle')}</h2><p>{t('reading:questions.closedReason')}</p></>;
    }
    if (locked[step]) return <LockPanel gate={gate} onBack={() => moveOn('read')} />;
    if (reviewing) {
      return (
        <ReviewPanel
          summary={summary}
          draftStatus={data.draftStatus}
          submitError={data.submitError}
          submitting={data.progressSubmitting}
          onBack={() => setReviewing(false)}
          onSubmit={submit}
          onOpen={(item) => {
            const list = item.kind === 'quiz' ? quiz : thinking;
            const index = list.findIndex((question) => String(question._id) === item.key);
            if (item.kind === 'quiz') setCheckIndex(index);
            else setThinkIndex(index);
            moveOn(item.kind === 'quiz' ? 'check' : 'think');
          }}
        />
      );
    }
    if (step === 'think') {
      if (!thinking.length) return null;
      const isLast = thinkIndex >= thinking.length - 1;
      const after = nextStep(steps, 'think');
      return (
        <ThinkPanel
          questions={thinking}
          index={Math.min(thinkIndex, thinking.length - 1)}
          answers={answers}
          onAnswer={data.changeAnswer}
          draftStatus={data.draftStatus}
          submitted={submitted}
          feedback={data.ctFeedback}
          onFeedback={feedbackFor}
          onBack={() => (thinkIndex > 0 ? setThinkIndex(thinkIndex - 1) : moveOn('read'))}
          onNext={() => {
            if (!isLast) setThinkIndex(thinkIndex + 1);
            else if (after === 'check' || submitted) moveOn(after);
            else setReviewing(true);
          }}
        />
      );
    }
    if (!quiz.length) return null;
    const isLast = checkIndex >= quiz.length - 1;
    return (
      <CheckPanel
        questions={quiz}
        index={Math.min(checkIndex, quiz.length - 1)}
        answers={answers}
        onAnswer={data.changeAnswer}
        draftStatus={data.draftStatus}
        submitted={submitted}
        results={data.questionResults}
        textDirection={textDirection}
        isLast={isLast}
        onBack={() => (checkIndex > 0 ? setCheckIndex(checkIndex - 1) : moveOn(previousStep(steps, 'check')))}
        onNext={() => {
          if (!isLast) setCheckIndex(checkIndex + 1);
          else if (submitted) moveOn('result');
          else setReviewing(true);
        }}
      />
    );
  };

  const renderPanel = () => {
    if (!content) return null;
    if (step === 'read') {
      return (
        <ReadPanel
          note={content.instructions}
          word={word}
          words={words}
          onWord={openWord}
          onHear={() => hearWord(word)}
          gate={gate}
          onFinish={finishReading}
          next={hasQuestions || submitted ? nextStep(steps, 'read') : null}
          onNext={() => moveOn(nextStep(steps, 'read'))}
          canComplete={!hasQuestions && !submitted}
          completing={data.progressSubmitting}
          onComplete={submit}
        />
      );
    }
    if (step === 'result') {
      return submitted ? (
        <ResultPanel
          score={data.score}
          completedAt={data.completedAt}
          updated={data.questionsUpdated}
          quiz={quiz}
          results={data.questionResults}
          onOpenQuestion={openQuestion}
          thinking={thinking}
          answers={answers}
          feedback={data.ctFeedback}
          onFeedback={feedbackFor}
          readAloudParts={Number(content?.fluency?.parts) || 0}
          readAloudTo={content.fluency?.enabled && content.fluency.parts > 0
            ? `/portal/reading/${assignmentId}/practice${level?.targetLevel === null || level?.targetLevel === undefined ? "" : `?level=${encodeURIComponent(level.targetLevel)}`}`
            : null}
        />
      ) : (
        <>
          <div className="rs-scroll"><h2>{t('reading:story.noResultTitle')}</h2><p>{t('reading:story.noResultYet')}</p></div>
          <button type="button" className="rs-button rs-button--go" onClick={() => moveOn(hasQuestions ? steps[steps.length - 2] : 'read')}>
            {t(hasQuestions ? 'reading:questions.answerQuestions' : 'reading:questions.backToStory')}
          </button>
        </>
      );
    }
    return renderQuestions();
  };

  const tone = step === 'read' ? 'is-read' : (step === 'result' && submitted ? 'is-result' : 'is-questions');
  const marks = { read: submitted, think: submitted, check: submitted, result: false };

  return (
    <div className="sp-page sp-headings rd-page rs-screen">
      <header className="rs-head">
        <Link className="rs-back" to="/portal/reading"><HiChevronLeft aria-hidden="true" />{t('reading:my.title')}</Link>
        <h1 title={content?.text?.title}><bdi>{content?.text?.title || t('reading:book.opening')}</bdi></h1>
        {content ? (
          <nav className="rs-steps" aria-label={t('reading:my.stepsLabel')}>
            {steps.map((id, index) => {
              const isLocked = locked[id] || (id === 'result' && !submitted);
              return (
                <button key={id} type="button" aria-current={id === step ? 'step' : undefined} onClick={() => goToStep(id)}>
                  <span className="rs-dot" aria-hidden="true">
                    {isLocked ? <HiLockClosed /> : (marks[id] ? <HiCheck /> : index + 1)}
                  </span>
                  {t(`reading:story.steps.${id}`)}
                  {isLocked ? <span className="rd-sr-only">{t('reading:book.status.locked')}</span> : null}
                </button>
              );
            })}
          </nav>
        ) : null}
      </header>
      <div className="rs-main" aria-busy={!content}>
        <StoryPage
          page={page}
          pageIndex={pageIndex}
          pageCount={pages.length}
          bodyRef={bodyRef}
          sheetRef={sheetRef}
          textSize={textSize}
          onTextSize={changeTextSize}
          levels={levels}
          levelIndex={levelIndex}
          recommendedIndex={content?.levelIsRecommended ? recommended : -1}
          onLevel={changeLevel}
          canListen={Boolean(content) && sound.available}
          listening={sound.listening}
          onListen={() => { wordSound.current?.cancel(); sound.toggle(page); }}
          slow={sound.slow}
          onSlow={() => sound.toggleSlow(page)}
          onPrepareListen={() => sound.prepare(page)}
          picked={step === 'read' ? word : null}
          onWord={openWord}
          onPage={turnPage}
          onPointerDown={onPointerDown}
          onPointerUp={onPointerUp}
          direction={direction}
          textDirection={textDirection}
          languageCode={languageCode}
        />
        <aside className={`rs-panel ${tone}`} ref={panelRef} tabIndex={-1} aria-label={t(`reading:story.steps.${step}`)}>
          {renderPanel()}
        </aside>
      </div>
    </div>
  );
};

/** Older links carry the assignment in the address or in the navigation state. */
const ReadingStoryPage = () => {
  const { textId } = useParams();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const assignmentId = searchParams.get('assignmentId') || location.state?.assignmentId || null;
  return <ReadingStory key={`${textId}|${assignmentId}`} textId={textId} assignmentId={assignmentId} />;
};

export default ReadingStoryPage;
