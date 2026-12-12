import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  HiOutlineArrowLeft,
  HiOutlineArrowsExpand,
  HiOutlineRefresh,
} from "react-icons/hi";
import { readGameMessage, sendToGame } from "../../pages/learningGames/bridge.js";
import learningGamesService from "../../services/learningGamesService.js";
import "./LearningGamePlayer.css";

const SAVE_DEBOUNCE_MS = 1500;

const LearningGamePlayer = ({
  html,
  mode = "play",
  attemptId = null,
  language = "en",
  initialState = null,
  onExit,
  onComplete,
  backLabel,
}) => {
  const { t } = useTranslation(["learningGames"]);
  const iframeRef = useRef(null);
  const wrapperRef = useRef(null);
  const readyRef = useRef(false);
  const saveTimerRef = useRef(null);
  const pendingProgressRef = useRef(null);
  const lastStateRef = useRef(null);
  const pendingCompleteRef = useRef(null);
  const completedRef = useRef(false);
  const attemptIdRef = useRef(attemptId);
  const checkpointsRef = useRef({});
  const [lang, setLang] = useState(language === "ar" ? "ar" : "en");
  const [status, setStatus] = useState(mode === "play" ? "idle" : "preview");
  const [finished, setFinished] = useState(null);

  useEffect(() => {
    attemptIdRef.current = attemptId;
  }, [attemptId]);

  const sendInit = useCallback(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;
    sendToGame(iframe, "init", {
      mode,
      lang,
      resume: lastStateRef.current || initialState || undefined,
    });
  }, [mode, lang, initialState]);

  const persistProgress = useCallback(async () => {
    const progress = pendingProgressRef.current;
    if (!progress || !attemptIdRef.current || mode !== "play") return;
    setStatus("saving");
    try {
      await learningGamesService.saveProgress(attemptIdRef.current, {
        state: progress.state,
        checkpoints: progress.checkpoints,
      });
      if (pendingProgressRef.current === progress) {
        pendingProgressRef.current = null;
      }
      setStatus("saved");
    } catch (error) {
      setStatus("error");
    }
  }, [mode]);

  const queueProgress = useCallback(
    (payload) => {
      if (mode !== "play" || !attemptIdRef.current) return;
      if (payload.checkpoint) {
        checkpointsRef.current[payload.checkpoint] = {
          id: payload.checkpoint,
          correct: true,
          tries: 1,
        };
      }
      if (payload.state) lastStateRef.current = payload.state;
      pendingProgressRef.current = {
        state: payload.state,
        checkpoints: Object.values(checkpointsRef.current),
      };
      setStatus("saving");
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = window.setTimeout(persistProgress, SAVE_DEBOUNCE_MS);
    },
    [mode, persistProgress],
  );

  const finishAttempt = useCallback(
    async (payload) => {
      if (mode !== "play" || !attemptIdRef.current) {
        return;
      }
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      setStatus("saving");
      try {
        await learningGamesService.completeAttempt(attemptIdRef.current, {
          state: payload.state || lastStateRef.current || pendingProgressRef.current?.state,
          checkpoints: payload.checkpoints,
          score: payload.score,
          maxScore: payload.maxScore,
        });
        setStatus("saved");
        setFinished({ score: payload.score, maxScore: payload.maxScore });
        completedRef.current = true;
        pendingProgressRef.current = null;
        pendingCompleteRef.current = null;
        onComplete?.({ score: payload.score, maxScore: payload.maxScore });
      } catch (error) {
        pendingCompleteRef.current = payload;
        setStatus("error");
      }
    },
    [mode, onComplete],
  );

  useEffect(() => {
    const handler = (event) => {
      const message = readGameMessage(event, iframeRef.current?.contentWindow);
      if (!message) return;
      if (message.type === "ready") {
        readyRef.current = true;
        sendInit();
      } else if (message.type === "progress") {
        queueProgress(message.payload);
      } else if (message.type === "complete") {
        if (completedRef.current) return;
        finishAttempt(message.payload);
      }
    };
    window.addEventListener("message", handler);
    return () => window.removeEventListener("message", handler);
  }, [queueProgress, finishAttempt, sendInit]);

  useEffect(() => {
    if (!readyRef.current) return;
    sendInit();
  }, [lang, sendInit]);

  useEffect(
    () => () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      if (pendingProgressRef.current) {
        persistProgress();
      }
    },
    [persistProgress],
  );

  const toggleFullscreen = () => {
    const target = wrapperRef.current;
    if (!target) return;
    if (document.fullscreenElement) {
      document.exitFullscreen?.();
    } else {
      target.requestFullscreen?.();
    }
  };

  const retrySave = () => {
    if (pendingCompleteRef.current) {
      finishAttempt(pendingCompleteRef.current);
      return;
    }
    persistProgress();
  };

  const statusCopy = {
    saved: t("learningGames:player.saved"),
    saving: t("learningGames:player.saving"),
    error: t("learningGames:player.saveFailed"),
    preview: t("learningGames:player.previewMode"),
    idle: "",
  };

  return (
    <div className="lg-player" ref={wrapperRef}>
      <iframe
        ref={iframeRef}
        className="lg-player__frame"
        title={t("learningGames:player.frameTitle")}
        sandbox="allow-scripts"
        allow="fullscreen"
        srcDoc={html}
        onLoad={sendInit}
      />
      <div className="lg-player__bar">
        <button type="button" className="lg-player__back" onClick={onExit}>
          <HiOutlineArrowLeft size={18} />
          <span>{backLabel || t("learningGames:player.back")}</span>
        </button>
        {mode !== "play" && (
          <div className="lg-player__langs" role="group">
            <button
              type="button"
              className={lang === "en" ? "is-active" : ""}
              onClick={() => setLang("en")}
            >
              EN
            </button>
            <button
              type="button"
              className={lang === "ar" ? "is-active" : ""}
              onClick={() => setLang("ar")}
            >
              عربي
            </button>
          </div>
        )}
        <div className="lg-player__actions">
          {mode === "play" && status !== "idle" && (
            <span className={`lg-player__pill is-${status}`}>
              {status === "error" ? (
                <button type="button" onClick={retrySave}>
                  <HiOutlineRefresh size={14} />
                  {t("learningGames:player.retry")}
                </button>
              ) : (
                statusCopy[status]
              )}
            </span>
          )}
          <button
            type="button"
            className="lg-player__icon"
            onClick={toggleFullscreen}
            aria-label={t("learningGames:player.fullscreen")}
            title={t("learningGames:player.fullscreen")}
          >
            <HiOutlineArrowsExpand size={18} />
          </button>
        </div>
      </div>
      {finished && (
        <div className="lg-player__done" role="status">
          <div className="lg-player__done-card">
            <strong>{t("learningGames:player.finishedTitle")}</strong>
            <p>
              {t("learningGames:player.finishedScore", {
                score: finished.score ?? 0,
                max: finished.maxScore ?? 0,
              })}
            </p>
            <button type="button" className="lg-player__primary" onClick={onExit}>
              {t("learningGames:player.finishedBack")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default LearningGamePlayer;
