import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  HiOutlineArrowLeft,
  HiOutlineCamera,
  HiOutlineCheckCircle,
  HiOutlineChevronRight,
  HiOutlineDocumentText,
  HiOutlineSparkles,
  HiOutlineX
} from 'react-icons/hi';
import { useHomeworkHelper } from './useHomeworkHelper.js';
import { problemStatusCounts, sourceChipOf, modeOptionsOf, explainOffCopy, formatBlockDate } from './homeworkState.js';
import './HomeworkHelperPage.css';

const STATUS_ICON = {
  solved: HiOutlineCheckCircle,
  explained: HiOutlineSparkles,
  open: HiOutlineDocumentText
};

const clampPoint = (value, max) => Math.min(Math.max(value, 0), Math.max(0, max));

export function CropStep({ file, busy, onUse, onRetake }) {
  const { t } = useTranslation(['tutor']);
  const frameRef = useRef(null);
  const imgRef = useRef(null);
  const gestureRef = useRef(null);
  const [rect, setRect] = useState({ x: 0, y: 0, width: 0, height: 0 });

  // The URL is created here, not in a render-time initializer, so StrictMode's
  // mount replay gets its own; the first cleanup would revoke what the image
  // was still loading.
  useEffect(() => {
    const img = imgRef.current;
    const next = URL.createObjectURL(file);
    img.src = next;
    return () => URL.revokeObjectURL(next);
  }, [file]);

  const localPoint = (event) => {
    const bounds = frameRef.current.getBoundingClientRect();
    return {
      x: clampPoint(event.clientX - bounds.left, bounds.width),
      y: clampPoint(event.clientY - bounds.top, bounds.height),
      width: bounds.width,
      height: bounds.height
    };
  };

  const defaultRect = () => {
    const bounds = frameRef.current?.getBoundingClientRect();
    if (!bounds) return;
    const margin = 0.04;
    setRect({
      x: bounds.width * margin,
      y: bounds.height * margin,
      width: bounds.width * (1 - margin * 2),
      height: bounds.height * (1 - margin * 2)
    });
  };

  const onImageLoad = () => {
    if (!rect.width) defaultRect();
  };

  const inside = (point) => (
    point.x >= rect.x
    && point.x <= rect.x + rect.width
    && point.y >= rect.y
    && point.y <= rect.y + rect.height
  );

  const onPointerDown = (event) => {
    if (busy) return;
    const point = localPoint(event);
    event.currentTarget.setPointerCapture(event.pointerId);
    if (inside(point)) {
      gestureRef.current = { mode: 'move', start: point, origin: rect };
    } else {
      gestureRef.current = { mode: 'draw', start: point };
      setRect({ x: point.x, y: point.y, width: 0, height: 0 });
    }
  };

  const onPointerMove = (event) => {
    const gesture = gestureRef.current;
    if (!gesture || busy) return;
    const point = localPoint(event);
    if (gesture.mode === 'move') {
      const maxX = point.width - gesture.origin.width;
      const maxY = point.height - gesture.origin.height;
      setRect({
        ...gesture.origin,
        x: clampPoint(gesture.origin.x + (point.x - gesture.start.x), maxX),
        y: clampPoint(gesture.origin.y + (point.y - gesture.start.y), maxY)
      });
      return;
    }
    setRect({
      x: Math.min(gesture.start.x, point.x),
      y: Math.min(gesture.start.y, point.y),
      width: Math.abs(point.x - gesture.start.x),
      height: Math.abs(point.y - gesture.start.y)
    });
  };

  const onPointerUp = () => {
    const gesture = gestureRef.current;
    gestureRef.current = null;
    if (gesture?.mode === 'draw' && (rect.width < 24 || rect.height < 24)) defaultRect();
  };

  const useThisPart = () => {
    const image = imgRef.current;
    const bounds = frameRef.current?.getBoundingClientRect();
    if (!image || !bounds || !rect.width || !rect.height) return;
    const ratioX = image.naturalWidth / bounds.width;
    const ratioY = image.naturalHeight / bounds.height;
    onUse({
      x: rect.x * ratioX,
      y: rect.y * ratioY,
      width: rect.width * ratioX,
      height: rect.height * ratioY
    });
  };

  return (
    <div className="hw-crop">
      <header className="hw-block-head">
        <h2>{t('tutor:homework.cropTitle')}</h2>
        <p>{t('tutor:homework.cropWarning')}</p>
      </header>

      <div
        className="hw-crop-frame"
        ref={frameRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        role="presentation"
      >
        <img
          ref={imgRef}
          alt={t('tutor:homework.cropPreviewAlt')}
          draggable={false}
          onLoad={onImageLoad}
        />
        <div
          className="hw-crop-rect"
          style={{ insetInlineStart: rect.x, insetBlockStart: rect.y, width: rect.width, height: rect.height }}
          aria-hidden="true"
        />
      </div>

      <div className="hw-actions">
        <button type="button" className="btn btn-primary" onClick={useThisPart} disabled={busy}>
          {t('tutor:homework.useCrop')}
        </button>
        <button type="button" className="btn btn-secondary" onClick={onRetake} disabled={busy}>
          {t('tutor:homework.retake')}
        </button>
      </div>
      <p className="hw-hint">{t('tutor:homework.cropDragHint')}</p>
    </div>
  );
}

export function ReadingStep({ onCancel }) {
  const { t } = useTranslation(['tutor']);
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 8000);
    return () => clearTimeout(timer);
  }, []);
  return (
    <div className="hw-reading" aria-live="polite">
      <div className="spinner" />
      <p>{t('tutor:homework.reading')}</p>
      {slow && <p className="hw-hint">{t('tutor:homework.stillReading')}</p>}
      <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>
        {t('tutor:homework.cancel')}
      </button>
    </div>
  );
}

export function LessonStartStep({ title, onCancel }) {
  const { t } = useTranslation(['tutor']);
  return (
    <div className="hw-reading" aria-live="polite">
      <div className="spinner" />
      <p dir="auto">{title ? t('tutor:homework.openingLesson', { title }) : t('tutor:homework.openingLessonPlain')}</p>
      <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>
        {t('tutor:homework.cancel')}
      </button>
    </div>
  );
}

function ProblemCard({ problem, onOpen }) {
  const { t } = useTranslation(['tutor']);
  const Icon = STATUS_ICON[problem.status] || STATUS_ICON.open;
  return (
    <button type="button" className="hw-problem" onClick={() => onOpen(problem.index)}>
      <span className="hw-problem-num">{problem.label || problem.index + 1}</span>
      <span className="hw-problem-main">
        <span className="hw-problem-text" dir="auto">{problem.text}</span>
        <span className={`hw-status is-${problem.status}`}>
          <Icon size={13} aria-hidden="true" />
          {t(`tutor:homework.status.${problem.status}`)}
        </span>
      </span>
      <HiOutlineChevronRight size={17} aria-hidden="true" className="hw-problem-go" />
    </button>
  );
}

function ChatStep({ state, sending, onBack, onMode, onSend }) {
  const { t, i18n } = useTranslation(['tutor']);
  const [draft, setDraft] = useState('');
  const threadRef = useRef(null);
  const lessonMode = state.data?.session?.source?.kind === 'lesson';
  const problem = (state.data?.session?.problems || []).find((row) => Number(row.index) === Number(state.problemIndex))
    || { label: '', text: '', status: 'open' };
  const modes = modeOptionsOf(state.data);
  const whyExplainOff = explainOffCopy(modes);
  const sessionClosed = state.data?.session?.status === 'closed';
  const tutorTurns = state.messages.filter((message) => message.role === 'tutor').length;
  const explainFirstTurn = state.mode === 'explain' && tutorTurns === 0 && !sessionClosed;

  useEffect(() => {
    if (threadRef.current) threadRef.current.scrollTop = threadRef.current.scrollHeight;
  }, [state.messages.length, sending]);

  const send = () => {
    const text = draft.trim();
    if (!text || sending || sessionClosed) return;
    setDraft('');
    onSend(text);
  };

  const onKeyDown = (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      send();
    }
  };

  return (
    <div className="hw-chat">
      <header className="hw-chat-head">
        {!lessonMode && (
          <button type="button" className="hw-back" onClick={onBack}>
            <HiOutlineArrowLeft size={15} aria-hidden="true" />
            {t('tutor:homework.backToProblems')}
          </button>
        )}
        <div className="hw-chat-problem" dir="auto">
          {problem.label && !lessonMode && <span className="hw-problem-num">{problem.label}</span>}
          <span>{problem.text}</span>
        </div>

        <div className="hw-modes" role="group" aria-label={t('tutor:homework.modeLabel')}>
          {['guide', 'explain'].map((mode) => (
            <button
              key={mode}
              type="button"
              className={state.mode === mode ? 'is-active' : ''}
              aria-pressed={state.mode === mode}
              disabled={mode === 'explain' && !modes.explain}
              onClick={() => onMode(mode)}
            >
              {t(`tutor:homework.mode.${mode}`)}
            </button>
          ))}
        </div>
        {!modes.explain && (
          <p className="hw-hint">
            {t(`tutor:${whyExplainOff.key}`, whyExplainOff.dated
              ? { date: formatBlockDate(modes.blockedUntil, i18n.language) }
              : undefined)}
          </p>
        )}
      </header>

      <div className="hw-thread" ref={threadRef}>
        {state.messages.length === 0 && !explainFirstTurn && (
          <p className="hw-thread-empty">
            {lessonMode ? t('tutor:homework.lessonThreadEmpty') : t('tutor:homework.threadEmpty')}
          </p>
        )}

        {state.messages.map((message) => (
          <article key={message.id} className={`hw-msg is-${message.role}`}>
            <div className="hw-msg-body">
              {message.role === 'student' && <span className="hw-msg-by">{t('tutor:you')}</span>}
              {message.role === 'tutor' && message.stage && (
                <span className={`hw-stage is-${message.stage}`}>{t(`tutor:homework.stage.${message.stage}`, { defaultValue: '' })}</span>
              )}
              <p className="hw-msg-text" dir="auto">
                {message.safetyFlag === 'safeguarding' ? t('tutor:homework.safety.reply') : message.text}
              </p>
            </div>
          </article>
        ))}

        {sending && (
          <article className="hw-msg is-tutor">
            <div className="hw-msg-body hw-typing" aria-live="polite">
              <span /><span /><span />
            </div>
          </article>
        )}
      </div>

      {explainFirstTurn ? (
        <div className="hw-actions">
          <button type="button" className="btn btn-primary" onClick={() => onSend('')} disabled={sending}>
            {t('tutor:homework.showSteps')}
          </button>
        </div>
      ) : sessionClosed ? (
        <p className="hw-closed">
          {lessonMode ? t('tutor:homework.lessonClosed') : t('tutor:homework.sessionClosed')}
        </p>
      ) : (
        <div className="hw-composer">
          <textarea
            value={draft}
            rows={2}
            maxLength={1500}
            placeholder={t('tutor:homework.placeholder')}
            aria-label={t('tutor:homework.placeholder')}
            disabled={sending}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={onKeyDown}
          />
          <div className="hw-composer-row">
            <span className="hw-counter">{t('tutor:homework.counter', { n: draft.length })}</span>
            <button type="button" className="btn btn-primary btn-sm" onClick={send} disabled={sending || !draft.trim()}>
              {sending ? t('tutor:homework.sending') : t('tutor:homework.send')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function ProblemsStep({ state, onOpen, onNewPhoto }) {
  const { t } = useTranslation(['tutor']);
  const counts = problemStatusCounts(state.data?.session);
  return (
    <section className="hw-problems">
      <div className="hw-problems-head">
        <h2>{t('tutor:homework.problems')}</h2>
        <span className="hw-problems-count">
          {t('tutor:homework.progress', { solved: counts.solved + counts.explained, total: counts.total })}
        </span>
      </div>
      <div className="hw-problem-list">
        {(state.data.session.problems || []).map((problem) => (
          <ProblemCard key={problem.index} problem={problem} onOpen={onOpen} />
        ))}
      </div>
      <button type="button" className="btn btn-ghost btn-sm hw-new-photo" onClick={onNewPhoto}>
        <HiOutlineCamera size={15} aria-hidden="true" />
        {t('tutor:homework.newPhoto')}
      </button>
    </section>
  );
}

/**
 * The photo helper, embedded in the chat column. It owns only the steps that
 * come after a photo is chosen in the composer: crop, reading, the problem
 * list and one problem's conversation. Leaving the flow (remove, retake, or a
 * failed read) hands the chat back to its normal lesson-based thread.
 */
function HomeworkFlow({
  state,
  reading,
  sending,
  errorText,
  canRetake,
  onUseCrop,
  onCancelReading,
  onCancelLesson,
  onBackToStart,
  onOpenProblem,
  onBackToProblems,
  onMode,
  onSend,
  onRetakePhoto,
  onLeave
}) {
  const { t } = useTranslation(['tutor']);
  const chip = sourceChipOf(state);

  return (
    <div className="tt-hw">
      {chip && (
        <div className="tt-hw-source">
          <span className="tt-hw-source-chip">
            {chip.kind === 'lesson'
              ? <HiOutlineDocumentText size={14} aria-hidden="true" />
              : <HiOutlineCamera size={14} aria-hidden="true" />}
            {chip.kind === 'lesson'
              ? t('tutor:homework.source.lesson', { title: chip.title })
              : t('tutor:homework.source.photo', { n: chip.problemCount })}
          </span>
          <button
            type="button"
            className="tt-hw-source-remove"
            onClick={onBackToStart}
            aria-label={chip.kind === 'lesson'
              ? t('tutor:homework.source.removeLesson')
              : t('tutor:homework.source.remove')}
          >
            <HiOutlineX size={16} aria-hidden="true" />
          </button>
        </div>
      )}

      {state.step === 'chat' ? (
        <>
          {errorText && (
            <div className="hw-alert" role="alert">
              <span>{errorText}</span>
            </div>
          )}
          <ChatStep
            state={state}
            sending={sending}
            onBack={onBackToProblems}
            onMode={onMode}
            onSend={onSend}
          />
        </>
      ) : (
        <div className="tt-hw-scroll">
          {state.step === 'crop' && state.file && (
            <CropStep file={state.file} busy={reading} onUse={onUseCrop} onRetake={onBackToStart} />
          )}
          {state.step === 'lesson' && (
            <LessonStartStep title={state.lesson?.title || ''} onCancel={onCancelLesson} />
          )}
          {state.step === 'reading' && <ReadingStep onCancel={onCancelReading} />}
          {state.step === 'problems' && state.data?.session && (
            <ProblemsStep state={state} onOpen={onOpenProblem} onNewPhoto={onBackToStart} />
          )}
          {state.step === 'start' && state.error && (
            <div className="hw-state">
              <p>{errorText}</p>
              <div className="hw-actions">
                {canRetake && (
                  <button type="button" className="btn btn-primary" onClick={onRetakePhoto}>
                    {t('tutor:homework.tryAnother')}
                  </button>
                )}
                <button type="button" className="btn btn-secondary" onClick={onLeave}>
                  {t('tutor:homework.backToChat')}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function HomeworkChat({
  initialFile,
  initialLesson,
  initialHome,
  subjectId,
  onExit,
  onPickAnother,
  onBalance,
  onRead
}) {
  const { t, i18n } = useTranslation(['tutor']);
  const helper = useHomeworkHelper({ initialFile, initialLesson, initialHome, onBalance, onRead });
  const {
    state,
    reading,
    sending,
    readCrop,
    cancelReading,
    cancelLessonStart,
    backToStart,
    openProblem,
    backToProblems,
    setMode,
    sendTurn,
    clearError
  } = helper;

  // A reset with no error means the child left the photo (retake/remove/new page).
  useEffect(() => {
    if (state.step === 'start' && !state.error) onExit();
  }, [state.step, state.error, onExit]);

  const errorText = state.error
    ? t(state.error.key, {
      date: formatBlockDate(state.error.until, i18n.language),
      defaultValue: state.error.message || t('tutor:homework.errors.generic')
    })
    : '';

  const canRetake = ['homework.errors.unreadable', 'homework.errors.badImage', 'homework.errors.useCrop']
    .includes(state.error?.key);

  return (
    <HomeworkFlow
      state={state}
      reading={reading}
      sending={sending}
      errorText={errorText}
      canRetake={canRetake}
      onUseCrop={(rect) => readCrop(rect, { subjectId })}
      onCancelReading={cancelReading}
      onCancelLesson={cancelLessonStart}
      onBackToStart={backToStart}
      onOpenProblem={openProblem}
      onBackToProblems={backToProblems}
      onMode={setMode}
      onSend={sendTurn}
      onRetakePhoto={onPickAnother}
      onLeave={() => { clearError(); onExit(); }}
    />
  );
}