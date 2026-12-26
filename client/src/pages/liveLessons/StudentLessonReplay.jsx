import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  HiOutlineArrowsPointingIn,
  HiOutlineArrowsPointingOut,
  HiOutlineChevronLeft,
  HiOutlineChevronRight,
  HiOutlinePause,
  HiOutlinePlay,
} from "react-icons/hi2";
import api from "../../config/api";
import LiveLessonSlide from "../../components/liveLessons/LiveLessonSlide";
import LiveStudentAnswer from "../../components/liveLessons/LiveStudentAnswer";
import LiveStudentResult from "../../components/liveLessons/LiveStudentResult";
import { useFeatureNamespaces } from "../../i18n/useFeatureNamespaces";
import {
  replayDurationSeconds,
  replayMomentAt,
  replayNeighbours,
  stopsForQuestion,
} from "../../utils/liveLessonReplay";
import "./LiveLessonSessionPage.css";
import "./StudentLessonReplay.css";

const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

const questionText = (question) => (
  question.kind === "fill_in_blank"
    ? String(question.prompt || "").replace(/\{\{\s*(?:blank:)?\s*[A-Za-z0-9_-]+\s*\}\}/g, "____")
    : question.prompt
);

/**
 * A shared replay as practice: the lesson fills the screen, stops at each question, and the student
 * answers and sees the result at once. Answers live only in this page's memory. The server checks
 * them without saving anything, so closing the replay forgets them.
 */
export default function StudentLessonReplay({ replay, sessionId }) {
  const { t } = useFeatureNamespaces("liveLessonStudent");
  const stageRef = useRef(null);
  const [seconds, setSeconds] = useState(0);
  const [playing, setPlaying] = useState(false);
  // The replay opens covering the whole window. The browser's own full screen is added where it
  // is allowed, so a phone that refuses it still shows only the lesson.
  const [expanded, setExpanded] = useState(true);
  const [results, setResults] = useState({});
  const [attempts, setAttempts] = useState({});
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState("");

  const duration = replayDurationSeconds(replay);
  const moment = useMemo(() => replayMomentAt(replay, seconds), [replay, seconds]);
  const { previous, next } = useMemo(() => replayNeighbours(replay, moment), [replay, moment]);
  const slide = moment?.slide;
  const slideId = slide ? String(slide._id) : "";
  const question = slide?.question || null;
  const result = results[slideId] || null;

  useEffect(() => {
    if (!playing) return undefined;
    const timer = window.setTimeout(() => {
      const upcoming = Math.min(seconds + 1, duration);
      if (upcoming >= duration || stopsForQuestion(replay, seconds, upcoming, new Set(Object.keys(results)))) {
        setPlaying(false);
      }
      setSeconds(upcoming);
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [playing, seconds, duration, replay, results]);

  const enterBrowserFullscreen = useCallback(async () => {
    try {
      await stageRef.current?.requestFullscreen?.();
    } catch {
      // Not allowed here (no recent tap, or the device has no full screen): the window is enough.
    }
  }, []);

  useEffect(() => {
    // The tap on "Watch replay" may still count as the tap a browser asks for.
    if (navigator.userActivation?.isActive) void enterBrowserFullscreen();
  }, [enterBrowserFullscreen]);

  useEffect(() => {
    const stage = stageRef.current;
    const onFullscreenChange = () => {
      if (!document.fullscreenElement) setExpanded(false);
    };
    const onKeyDown = (event) => {
      if (event.key === "Escape" && !document.fullscreenElement) setExpanded(false);
    };
    document.addEventListener("fullscreenchange", onFullscreenChange);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("fullscreenchange", onFullscreenChange);
      window.removeEventListener("keydown", onKeyDown);
      if (stage && document.fullscreenElement === stage) document.exitFullscreen().catch(() => {});
    };
  }, []);

  const toggleExpanded = () => {
    if (expanded) {
      setExpanded(false);
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      return;
    }
    setExpanded(true);
    void enterBrowserFullscreen();
  };

  const goTo = (value) => {
    setPlaying(false);
    setCheckError("");
    setSeconds(value);
  };

  const checkAnswer = async (payload) => {
    if (checking) return;
    setPlaying(false);
    setChecking(true);
    setCheckError("");
    try {
      const response = await api.post(`/live/sessions/${sessionId}/replay/check`, { slideId, ...payload });
      setResults((current) => ({ ...current, [slideId]: response.data.data }));
    } catch {
      setCheckError(t("replay.checkFailed"));
    } finally {
      setChecking(false);
    }
  };

  const tryAgain = () => {
    setResults((current) => {
      const { [slideId]: _removed, ...rest } = current;
      return rest;
    });
    setAttempts((current) => ({ ...current, [slideId]: (current[slideId] || 0) + 1 }));
  };

  return (
    <div className={`student-replay${expanded ? " is-expanded" : ""}`} ref={stageRef}>
      <header className="student-replay-bar">
        <div className="student-replay-title">
          <strong dir="auto">{replay.lesson?.title}</strong>
          <span>{t("replay.notSaved")}</span>
        </div>
        <button type="button" className="live-session-secondary" onClick={toggleExpanded}>
          {expanded ? <HiOutlineArrowsPointingIn aria-hidden="true" /> : <HiOutlineArrowsPointingOut aria-hidden="true" />}
          {expanded ? t("replay.closeFullScreen") : t("replay.fullScreen")}
        </button>
      </header>

      <div className="student-replay-stage">
        <LiveLessonSlide
          slide={slide}
          index={moment?.currentSlideIndex || 0}
          total={replay.lesson?.slides?.length || 0}
          language={replay.lesson?.language}
          allowScripts
          hidden={moment?.slideHidden}
          hideHtmlHeader
        >
          {question && (
            <section className="live-question-card student-replay-question">
              <div className="live-question-topline">
                <span>{question.kind === "tf" ? t("status.trueFalse") : t("status.yourAnswer")}</span>
                <span>{t("replay.practice")}</span>
              </div>
              <h2 dir="auto">{questionText(question)}</h2>
              <LiveStudentAnswer
                key={`${slideId}-${attempts[slideId] || 0}-${result ? "checked" : "open"}`}
                question={question}
                answer={result?.answer || null}
                canAnswer={!result}
                submitting={checking}
                onSubmit={checkAnswer}
                review={result?.review || null}
                revealed={Boolean(result)}
                practice
              />
              {checkError && <p className="student-replay-error" role="alert">{checkError}</p>}
              {result && (
                <>
                  <LiveStudentResult
                    answered
                    isCorrect={result.isCorrect}
                    partly={result.partlyCorrect}
                    pendingLabel={t("replay.needsTeacher")}
                    explanation={result.explanation}
                  />
                  <button type="button" className="live-session-secondary student-replay-again" onClick={tryAgain}>
                    {t("replay.tryAgain")}
                  </button>
                </>
              )}
            </section>
          )}
        </LiveLessonSlide>
      </div>

      {moment?.paused && <div className="live-replay-paused">{t("replay.wasPaused")}</div>}

      <div className="live-replay-controls student-replay-controls">
        <button
          type="button"
          className="live-session-secondary"
          onClick={() => goTo(Math.ceil(previous.offsetMs / 1000))}
          disabled={!previous}
        >
          <HiOutlineChevronLeft className="student-replay-arrow" aria-hidden="true" /> {t("replay.previous")}
        </button>
        <button
          type="button"
          className="live-session-secondary"
          onClick={() => {
            if (!playing && seconds >= duration) setSeconds(0);
            setPlaying((value) => !value);
          }}
        >
          {playing ? <HiOutlinePause aria-hidden="true" /> : <HiOutlinePlay aria-hidden="true" />}
          {playing ? t("replay.pause") : t("replay.play")}
        </button>
        <span>{clock(seconds)}</span>
        <input
          type="range"
          min="0"
          max={duration}
          value={seconds}
          onChange={(event) => goTo(Number(event.target.value))}
          aria-label={t("replay.seek")}
        />
        <span>{clock(duration)}</span>
        <button
          type="button"
          className="live-session-secondary"
          onClick={() => goTo(Math.ceil(next.offsetMs / 1000))}
          disabled={!next}
        >
          {t("replay.next")} <HiOutlineChevronRight className="student-replay-arrow" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
