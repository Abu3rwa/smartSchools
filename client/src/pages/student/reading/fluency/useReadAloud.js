import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import readingService from "../../../../services/readingService.js";
import { playChain } from "../../../../utils/vocabAudio.js";
import {
  canSpeak,
  chunkForSpeech,
  speakChunks,
  speechLang,
} from "../ReadingViewPage/readAloud.js";
import { useFluencyRecorder } from "./useFluencyRecorder.js";

const newKey = () =>
  globalThis.crypto?.randomUUID?.() ||
  `fl-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

const errorCode = (error) => error?.response?.data?.code || "";

// Slowing the model voice must not turn it into a growl.
const preservePitch = (audio) => {
  if (!audio) return;
  audio.preservesPitch = true;
  audio.mozPreservesPitch = true;
  audio.webkitPreservesPitch = true;
};

/**
 * Everything the read-aloud screen knows and does: loading, the model voice and its yellow
 * word, the recording, sending it once, and the result. The components only draw it.
 */
export const useReadAloud = (assignmentId, selectedLevel = null) => {
  const { t } = useTranslation(["reading"]);

  const [view, setView] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [activeKey, setActiveKey] = useState("");
  const [stage, setStage] = useState("listen");
  const [speed, setSpeed] = useState(1);
  const [speaking, setSpeaking] = useState(false);
  const [listenedKeys, setListenedKeys] = useState({});
  const [consentGiven, setConsentGiven] = useState(false);
  const [showConsent, setShowConsent] = useState(false);
  const [result, setResult] = useState(null);
  const [history, setHistory] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [sendError, setSendError] = useState("");
  const [idempotencyKey, setIdempotencyKey] = useState("");
  const [word, setWord] = useState(null);
  const [currentWord, setCurrentWord] = useState(-1);
  const [modelUrl, setModelUrl] = useState("");

  const speechRef = useRef(null);
  const audioRef = useRef(null);
  const modelAudioCacheRef = useRef(new Map());
  const modelTimesRef = useRef([]);
  const playModeRef = useRef("");
  const highlightFrameRef = useRef(0);
  const recorder = useFluencyRecorder();
  const audioSupported = canSpeak();

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError(null);
    readingService
      .getFluencyAssignment(assignmentId, selectedLevel)
      .then((response) => {
        if (!active) return;
        const data = response.data.data;
        setView(data);
        setConsentGiven(Boolean(data.consent?.accepted));
        const openPart =
          data.parts.find((part) => !part.progress.goalMet && part.available) ||
          data.parts.find((part) => part.available) ||
          data.parts[0];
        setActiveKey(openPart?.key || "");
      })
      .catch((error) => {
        if (!active) return;
        setLoadError({
          code: errorCode(error),
          message: error?.response?.data?.message || "",
        });
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [assignmentId, selectedLevel]);

  useEffect(
    () => () => {
      speechRef.current?.cancel();
      audioRef.current?.pause();
      if (highlightFrameRef.current)
        cancelAnimationFrame(highlightFrameRef.current);
      for (const url of modelAudioCacheRef.current.values())
        URL.revokeObjectURL(url);
      modelAudioCacheRef.current.clear();
    },
    [],
  );

  // A teacher can generate the model voice while this page is already open.
  const viewRef = useRef(null);
  useEffect(() => {
    viewRef.current = view;
  }, [view]);
  const lastAudioRefreshRef = useRef(0);
  useEffect(() => {
    const refreshAudio = () => {
      if (document.visibilityState !== "visible") return;
      const current = viewRef.current;
      if (!current?.parts?.some((part) => part.available && !part.modelAudio))
        return;
      if (Date.now() - lastAudioRefreshRef.current < 30000) return;
      lastAudioRefreshRef.current = Date.now();
      readingService
        .getFluencyAssignment(assignmentId, selectedLevel)
        .then((response) => {
          const data = response.data?.data;
          if (data) setView(data);
        })
        .catch(() => {});
    };
    document.addEventListener("visibilitychange", refreshAudio);
    window.addEventListener("focus", refreshAudio);
    return () => {
      document.removeEventListener("visibilitychange", refreshAudio);
      window.removeEventListener("focus", refreshAudio);
    };
  }, [assignmentId, selectedLevel]);

  const activeIndex = useMemo(
    () => (view?.parts || []).findIndex((part) => part.key === activeKey),
    [view, activeKey],
  );
  const activePart = activeIndex >= 0 ? view.parts[activeIndex] : null;

  useEffect(() => {
    modelTimesRef.current = activePart?.wordTimes || [];
    setCurrentWord(-1);
  }, [activePart?.key]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setModelUrl("");
    const part = activePart;
    if (!part?.modelAudio || !part.wordTimes?.length) return undefined;
    const cacheKey = `${part.key}|${part.modelAudioHash || part.level || ""}`;
    const cached = modelAudioCacheRef.current.get(cacheKey);
    if (cached) {
      setModelUrl(cached);
      return undefined;
    }
    let active = true;
    readingService
      .getFluencyModelAudio(
        view.assignment.textId,
        part.key,
        part.level,
        part.modelAudioHash,
      )
      .then((response) => {
        if (!active) return;
        const url = URL.createObjectURL(response.data);
        modelAudioCacheRef.current.set(cacheKey, url);
        setModelUrl(url);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [ // eslint-disable-line react-hooks/exhaustive-deps
    activePart?.key,
    activePart?.modelAudio,
    activePart?.modelAudioHash,
    view?.assignment?.textId,
  ]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.playbackRate = speed;
    preservePitch(audio);
  }, [speed, modelUrl]);

  const stopHighlight = useCallback(() => {
    if (highlightFrameRef.current)
      cancelAnimationFrame(highlightFrameRef.current);
    highlightFrameRef.current = 0;
    setCurrentWord(-1);
  }, []);

  const stopSpeech = useCallback(() => {
    speechRef.current?.cancel();
    speechRef.current = null;
    playModeRef.current = "";
    if (audioRef.current) {
      audioRef.current.pause();
      try {
        audioRef.current.currentTime = 0;
      } catch {
        // A media element with no source yet has no timeline to reset.
      }
    }
    stopHighlight();
    setSpeaking(false);
  }, [stopHighlight]);

  useEffect(() => {
    stopSpeech();
    setResult(null);
    setHistory(null);
    setSendError("");
    setStage("listen");
    setWord(null);
    if (recorder.phase === "review") recorder.discard();
  }, [activeKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setResult(null);
    setHistory(null);
    setSendError("");
    setStage("listen");
  }, [selectedLevel]);

  const loadHistory = useCallback(
    (key) => {
      readingService
        .getFluencyAttempts(assignmentId, key)
        .then((response) => setHistory(response.data.data.attempts || []))
        .catch(() => setHistory([]));
    },
    [assignmentId],
  );

  const hearWord = (text) => playChain({ urls: [], text });

  const openWord = (item) => {
    hearWord(item.original);
    setWord(item);
  };

  // After listening, the next step is the microphone.
  const finishListening = (part) => {
    setListenedKeys((previous) => ({ ...previous, [part.key]: true }));
    if (part.remaining > 0 && view.daily.used < view.daily.limit) {
      setStage((current) => (current === "listen" ? "read" : current));
    }
  };

  const startHighlight = () => {
    stopHighlight();
    const tick = () => {
      const audio = audioRef.current;
      const times = modelTimesRef.current;
      if (!audio || audio.paused || audio.ended) return;
      const time = audio.currentTime;
      let index = -1;
      for (let position = 0; position < times.length; position += 1) {
        if (time >= times[position][0]) index = position;
        else break;
      }
      setCurrentWord((previous) => (previous === index ? previous : index));
      highlightFrameRef.current = requestAnimationFrame(tick);
    };
    highlightFrameRef.current = requestAnimationFrame(tick);
  };

  const handleAudioEnded = () => {
    playModeRef.current = "";
    stopHighlight();
    setSpeaking(false);
    if (activePart) finishListening(activePart);
  };

  const handleAudioError = () => {
    playModeRef.current = "";
    stopHighlight();
    setSpeaking(false);
  };

  const toggleListening = async () => {
    if (!activePart) return;
    if (speaking) {
      stopSpeech();
      return;
    }

    if (modelUrl && activePart.modelAudio && activePart.wordTimes?.length) {
      const audio = audioRef.current;
      if (audio) {
        setWord(null);
        playModeRef.current = "model";
        audio.src = modelUrl;
        audio.playbackRate = speed;
        preservePitch(audio);
        try {
          await audio.play();
          setSpeaking(true);
          startHighlight();
          readingService
            .recordFluencyListen({
              assignmentId,
              blockKey: activePart.key,
            })
            .catch(() => {});
          return;
        } catch {
          playModeRef.current = "";
          stopHighlight();
        }
      }
    }

    if (!audioSupported) {
      finishListening(activePart);
      return;
    }
    setWord(null);
    playModeRef.current = "speech";
    speechRef.current = speakChunks(chunkForSpeech(activePart.text), {
      lang: speechLang("en"),
      rate: speed,
      onEnd: () => {
        speechRef.current = null;
        playModeRef.current = "";
        setSpeaking(false);
        finishListening(activePart);
      },
    });
    setSpeaking(true);
    readingService
      .recordFluencyListen({
        assignmentId,
        blockKey: activePart.key,
      })
      .catch(() => {});
  };

  const changeSpeed = (nextSpeed) => {
    if (nextSpeed === speed) return;
    if (playModeRef.current === "model" && audioRef.current) {
      setSpeed(nextSpeed);
      return;
    }
    stopSpeech();
    setSpeed(nextSpeed);
  };

  const applyResult = (data) => {
    setView((previous) => {
      if (!previous) return previous;
      const scoredKey = data.attempt.blockKey || activePart?.key;
      const parts = previous.parts.map((part) => {
        if (part.key !== scoredKey) return part;
        const remaining =
          data.attempt.status === "scored"
            ? Math.max(0, part.remaining - 1)
            : part.remaining;
        return {
          ...part,
          progress: data.progress,
          remaining,
          canRecord:
            previous.daily.used + 1 < previous.daily.limit && remaining > 0,
        };
      });
      const dailyUsed = previous.daily.used + 1;
      const dailyOpen = dailyUsed < previous.daily.limit;
      const partsDone = parts.filter(
        (part) => part.progress.readings >= previous.assignment.minReadings,
      ).length;
      const readings = parts.reduce(
        (total, part) => total + part.progress.readings,
        0,
      );
      return {
        ...previous,
        parts: parts.map((part) => ({
          ...part,
          canRecord: dailyOpen && part.remaining > 0,
        })),
        daily: { ...previous.daily, used: dailyUsed },
        canRecord: dailyOpen && parts.some((part) => part.remaining > 0),
        assignment: {
          ...previous.assignment,
          partsDone,
          readings,
          allPartsDone: parts.length > 0 && partsDone === parts.length,
        },
      };
    });
  };

  const beginReading = () => {
    if (!consentGiven) {
      setSendError("");
      setStage("read");
      setShowConsent(true);
      return;
    }
    if (!idempotencyKey) setIdempotencyKey(newKey());
    setSendError("");
    stopSpeech();
    setStage("read");
    recorder.start();
  };

  const acceptConsent = async () => {
    setSendError("");
    try {
      await readingService.recordFluencyConsent();
      setConsentGiven(true);
      setShowConsent(false);
      if (!idempotencyKey) setIdempotencyKey(newKey());
      stopSpeech();
      setStage("read");
      recorder.start();
    } catch {
      setSendError(t("reading:fluency.consentFailed"));
    }
  };

  const startOver = async () => {
    await recorder.discard();
    setIdempotencyKey(newKey());
    setSendError("");
  };

  const rerecord = async () => {
    setIdempotencyKey(newKey());
    setSendError("");
    setStage("read");
    await recorder.rerecord();
  };

  const sendRecording = async () => {
    if (!recorder.blob || !activePart) return;
    setSubmitting(true);
    setSendError("");
    try {
      const response = await readingService.scoreFluencyAttempt({
        assignmentId,
        blockKey: activePart.key,
        level: activePart.level,
        recordedSec: recorder.seconds,
        idempotencyKey,
        audio: recorder.blob,
      });
      const data = response.data.data;
      setResult(data);
      applyResult(data);
      setStage("result");
      loadHistory(activePart.key);
      await recorder.discard();
    } catch (error) {
      const code = errorCode(error);
      if (code === "FLUENCY_CONSENT_REQUIRED") {
        setConsentGiven(false);
        setShowConsent(true);
        setStage("read");
      }
      const message =
        code === "FLUENCY_DAILY_CAP_REACHED"
          ? t("reading:fluency.dailyCap")
          : code === "FLUENCY_PART_CAP_REACHED"
            ? t("reading:fluency.capReached", {
                count: view?.assignment.maxReadingsPerPart,
              })
            : code === "FLUENCY_CONSENT_REQUIRED"
              ? t("reading:fluency.consentRequired")
              : code === "AI_CREDIT_REQUIRED" || code === "AI_CREDIT_PAUSED"
                ? t("reading:fluency.noCredit")
                : error?.response?.data?.message ||
                  t("reading:fluency.sendFailed");
      setSendError(message);
    } finally {
      setSubmitting(false);
    }
  };

  const readAgain = () => {
    setResult(null);
    setStage(mustListen ? "listen" : "read");
    setIdempotencyKey(newKey());
  };

  const selectPart = (key) => {
    if (
      key === activeKey ||
      recorder.phase === "recording" ||
      recorder.phase === "review"
    )
      return;
    setIdempotencyKey(newKey());
    setActiveKey(key);
  };

  const nextOpenPart = (view?.parts || [])
    .slice(activeIndex + 1)
    .find((part) => part.available);

  const nextPart = () => {
    if (!nextOpenPart) return;
    setIdempotencyKey(newKey());
    setActiveKey(nextOpenPart.key);
  };

  const recorded = Boolean(activePart?.modelAudio);
  const listenAvailable = audioSupported || recorded;
  const mustListen = Boolean(view?.assignment.requireListenFirst)
    && listenAvailable
    && !listenedKeys[activePart?.key];
  const dailyOpen = Boolean(view) && view.daily.used < view.daily.limit;
  const capped = Boolean(activePart) && (activePart.remaining <= 0 || !dailyOpen);
  const busy = submitting || ["requesting", "recording", "review"].includes(recorder.phase);

  const goToStage = (next) => {
    if (busy || next === stage) return;
    if (next === "read" && (mustListen || !activePart?.available)) return;
    if (next === "result" && !result) return;
    stopSpeech();
    setShowConsent(false);
    setSendError("");
    setStage(next);
  };

  return {
    view,
    loading,
    loadError,
    activeIndex,
    activePart,
    stage,
    goToStage,
    speed,
    changeSpeed,
    speaking,
    toggleListening,
    audioRef,
    handleAudioEnded,
    handleAudioError,
    currentWord,
    listenAvailable,
    // With browser speech there are no word times, so there is no yellow word to follow.
    followsWords: Boolean(modelUrl && recorded && activePart.wordTimes?.length),
    listenWaiting: !audioSupported && recorded && !modelUrl,
    mustListen,
    dailyOpen,
    capped,
    busy,
    word,
    openWord,
    hearWord,
    recorder,
    showConsent,
    acceptConsent,
    declineConsent: () => {
      setShowConsent(false);
      setStage("listen");
    },
    beginReading,
    finishRecording: recorder.stop,
    startOver,
    rerecord,
    sendRecording,
    submitting,
    sendError,
    result,
    history,
    readAgain,
    selectPart,
    nextPart,
    hasNextPart: Boolean(nextOpenPart),
  };
};
