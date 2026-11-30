import { useCallback, useEffect, useRef, useState } from "react";
import i18n from "../../../../i18n/index.js";
import tutorService from "../../../../services/tutorService.js";
import { formatBlockDate } from "../homework/homeworkState.js";
import { createClipQueue } from "./clipQueue.js";

const unwrap = (response) => response?.data?.data;
const errorText = (error) => error?.response?.data?.message || "";
const blobOf = async (request) => (await request).data;
/** A refused mode switch is the child's own tap, so it answers in their language. */
const modeErrorText = (error) => {
  const body = error?.response?.data || {};
  if (body.code === "HOMEWORK_MODE_NOT_ALLOWED") {
    return i18n.t("tutor:homework.errors.modeNotAllowed");
  }
  if (body.code === "HOMEWORK_EXPLAIN_BLOCKED") {
    return i18n.t("tutor:homework.errors.explainBlocked", {
      date: formatBlockDate(body.data?.until, i18n.language),
    });
  }
  return "";
};

const TAP_MS = 700;
const SEGMENT_GAP_MS = 260;
const SHORT_TAP_MS = 2000;
const TAP_MODE_KEY = "gb.voiceTapToToggle";
const HIDDEN_RELEASE_MS = 45 * 1000;

const dev = Boolean(import.meta.env?.DEV);
const mark = (name) => {
  if (dev && typeof performance !== "undefined") performance.mark(name);
};
const measure = (name, from) => {
  if (!dev || typeof performance === "undefined") return;
  try {
    performance.measure(name, from);
    const entry = performance.getEntriesByName(name).pop();
    console.debug(`[voice] ${name}: ${Math.round(entry.duration)}ms`);
    performance.clearMarks(from);
    performance.clearMeasures(name);
  } catch {
    /* the mark may have been cleared by a cancel */
  }
};

const recorderMime = () => {
  if (typeof MediaRecorder === "undefined") return "";
  return (
    ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"].find(
      (type) => MediaRecorder.isTypeSupported(type),
    ) || ""
  );
};

const readTapMode = () => {
  try {
    return localStorage.getItem(TAP_MODE_KEY) === "1";
  } catch {
    return false;
  }
};

/**
 * The voice page: pick a lesson, then talk. The board is the server's message
 * list, so what is on screen after a reload always matches what was spoken.
 */
export const useVoiceTutor = () => {
  const [home, setHome] = useState(null);
  // The homework launcher's own read cost and daily photos, when it is on.
  const [homework, setHomework] = useState(null);
  // The class's finished lessons, listed only when the live-lesson switch is on.
  const [reviewLessons, setReviewLessons] = useState(null);
  const [reviewLoading, setReviewLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [outlineLoading, setOutlineLoading] = useState(false);
  const [subjectId, setSubjectId] = useState("");
  const [session, setSession] = useState(null);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState("");
  const [phase, setPhase] = useState("idle");
  const [preparing, setPreparing] = useState(false);
  // Which spoken part is playing, or null when the whole turn should be shown.
  const [speakingIndex, setSpeakingIndex] = useState(null);
  // Set once at press time; RecordingTimer turns it into seconds on its own.
  const [listeningStartedAt, setListeningStartedAt] = useState(0);
  const [shortTap, setShortTap] = useState(false);
  const [soundFailed, setSoundFailed] = useState(false);
  const [micStatus, setMicStatus] = useState("unknown");
  const [micOpen, setMicOpen] = useState(false);
  const [tapToToggle, setTapToToggleState] = useState(readTapMode);
  const [canRetry, setCanRetry] = useState(false);
  const [pendingStudentText, setPendingStudentText] = useState("");
  // What the student just said: { text, status: "sending" | "sent" | "failed", voice }
  const [lastSaid, setLastSaid] = useState(null);
  // A homework session shows the heard words first, so the child can fix them.
  const [heard, setHeard] = useState(null);

  const recorderRef = useRef(null);
  // A press can end while the browser is still asking for microphone access.
  // The press state is tracked outside React so the late permission is honoured.
  const holdingRef = useRef(false);
  const chunksRef = useRef([]);
  const streamRef = useRef(null);
  const startedAtRef = useRef(0);
  const autoStopRef = useRef(null);
  const shortTapTimerRef = useRef(null);
  const audioRef = useRef(null);
  const gapRef = useRef(null);
  const lastSegmentsRef = useRef([]);
  const lastSourceRef = useRef("");
  const lastTurnRef = useRef(null);
  const playTokenRef = useRef(0);
  const mountedRef = useRef(true);
  // Hold-Control state lives outside React so a keyup always matches its keydown.
  const ctrlRef = useRef({ held: false, cancelled: false });
  const micStatusRef = useRef("unknown");
  const retryRef = useRef(null);
  const outlineCacheRef = useRef(new Map());
  const homeRequestRef = useRef(null);
  const queueRef = useRef(null);
  if (!queueRef.current) queueRef.current = createClipQueue();

  const sessionRef = useRef(session);
  const phaseRef = useRef(phase);
  const startListeningRef = useRef(null);
  const stopListeningRef = useRef(null);
  const cancelListeningRef = useRef(null);
  const tapModeRef = useRef(tapToToggle);
  const textOnlyRef = useRef(false);
  const heardRef = useRef(null);
  // The mode of the next spoken turn in a homework session (guide | explain).
  const modeRef = useRef("guide");

  const canRecord =
    typeof navigator !== "undefined" &&
    Boolean(navigator.mediaDevices?.getUserMedia);
  const textOnly =
    !canRecord ||
    ["denied", "blocked", "missing", "unsupported"].includes(micStatus);

  sessionRef.current = session;
  phaseRef.current = phase;
  tapModeRef.current = tapToToggle;
  textOnlyRef.current = textOnly;
  heardRef.current = heard;
  modeRef.current = session?.mode === "explain" ? "explain" : "guide";

  const setMic = useCallback((value) => {
    micStatusRef.current = value;
    setMicStatus(value);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const data = unwrap(await tutorService.voiceHome());
        if (!active || !mountedRef.current) return;
        setHome(data);
        const only = data.subjects?.length === 1 ? data.subjects[0] : null;
        if (only) {
          if (Array.isArray(data.outline) && data.outline.length) {
            outlineCacheRef.current.set(String(only.id), data.outline);
          }
          setSubjectId(only.id);
        }
      } catch (fetchError) {
        if (active && mountedRef.current) {
          setError(errorText(fetchError) || i18n.t("tutor:voice.errors.load"));
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const data = unwrap(await tutorService.homeworkHome());
        if (active && mountedRef.current) setHomework(data || null);
      } catch {
        // Homework help off means no launcher at all, never an error on this page.
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // Only fetched when the home payload says the live-lesson switch is on, and
  // only the child's own class lessons that a teacher shared for replay.
  useEffect(() => {
    if (homework?.lessonsEnabled !== true) return undefined;
    let active = true;
    setReviewLoading(true);
    (async () => {
      try {
        const data = unwrap(await tutorService.homeworkLessons());
        if (active && mountedRef.current) {
          setReviewLessons(Array.isArray(data?.lessons) ? data.lessons : []);
        }
      } catch {
        if (active && mountedRef.current) setReviewLessons([]);
      } finally {
        if (active && mountedRef.current) setReviewLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [homework?.lessonsEnabled]);

  useEffect(() => {
    if (!subjectId) return undefined;
    const key = String(subjectId);
    const cached = outlineCacheRef.current.get(key);
    if (cached?.length) {
      setHome((current) => {
        if (!current) return current;
        const subject =
          current.subjects?.find((row) => String(row.id) === key) ||
          current.subject;
        return { ...current, subject, outline: cached };
      });
      setOutlineLoading(false);
      return undefined;
    }

    homeRequestRef.current?.abort();
    const controller = new AbortController();
    homeRequestRef.current = controller;
    let active = true;
    setOutlineLoading(true);
    (async () => {
      try {
        const data = unwrap(
          await tutorService.voiceHome(
            { subjectId },
            { signal: controller.signal },
          ),
        );
        if (!active || !mountedRef.current) return;
        setHome(data);
        outlineCacheRef.current.set(key, data.outline || []);
      } catch (fetchError) {
        if (!active || controller.signal.aborted || !mountedRef.current) return;
        setError(errorText(fetchError) || i18n.t("tutor:voice.errors.load"));
      } finally {
        if (active) setOutlineLoading(false);
      }
    })();
    return () => {
      active = false;
      controller.abort();
    };
  }, [subjectId]);

  useEffect(() => {
    if (!canRecord) {
      setMic("unsupported");
      return undefined;
    }
    let active = true;
    navigator.permissions
      ?.query?.({ name: "microphone" })
      ?.then((status) => {
        if (!active) return;
        if (status.state === "denied") setMic("blocked");
        else if (status.state === "granted") setMic("ready");
      })
      .catch(() => {
        /* older browsers do not expose the microphone permission */
      });
    return () => {
      active = false;
    };
  }, [canRecord, setMic]);

  const releaseMic = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setMicOpen(false);
  }, []);

  /** One stream for the whole session: no permission prompt on the first press. */
  const ensureMic = useCallback(async () => {
    if (streamRef.current) return streamRef.current;
    if (!canRecord) {
      setMic("unsupported");
      return null;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getAudioTracks().forEach((track) => {
        track.enabled = false;
      });
      streamRef.current = stream;
      setMic("ready");
      setMicOpen(true);
      return stream;
    } catch (micError) {
      const name = micError?.name || "";
      const missing =
        name === "NotFoundError" || name === "DevicesNotFoundError";
      setMic(missing ? "missing" : "blocked");
      return null;
    }
  }, [canRecord, setMic]);

  const checkMic = useCallback(async () => {
    if (!canRecord) {
      setMic("unsupported");
      return "unsupported";
    }
    const stream = await ensureMic();
    return stream ? "ready" : micStatusRef.current;
  }, [canRecord, ensureMic, setMic]);

  const stopAutoStop = useCallback(() => {
    if (autoStopRef.current) clearTimeout(autoStopRef.current);
    autoStopRef.current = null;
  }, []);

  /** One sequence at a time: stopping the voice also ends its reveal timeline. */
  const stopPlayback = useCallback(({ reveal = true } = {}) => {
    playTokenRef.current += 1;
    queueRef.current?.cancel();
    if (gapRef.current) clearTimeout(gapRef.current);
    gapRef.current = null;
    if (audioRef.current) {
      audioRef.current.onended = null;
      audioRef.current.onerror = null;
      audioRef.current.pause();
      audioRef.current = null;
    }
    if (reveal) setSpeakingIndex(null);
    setPreparing(false);
    setPhase((current) => (current === "speaking" ? "idle" : current));
  }, []);

  useEffect(
    () => () => {
      stopAutoStop();
      releaseMic();
      stopPlayback({ reveal: false });
      queueRef.current?.clear();
      if (shortTapTimerRef.current) clearTimeout(shortTapTimerRef.current);
    },
    [releaseMic, stopAutoStop, stopPlayback],
  );

  const playLazy = useCallback(async ({ turnId, clips, sessionId: id }) => {
    if (!id || !turnId || !clips?.length) {
      setPhase("idle");
      return { failed: false };
    }
    if (dev) {
      console.debug(`[voice] playLazy: ${clips.length} clips for turn ${turnId}`);
    }
    setSoundFailed(false);
    setPreparing(true);
    const result = await queueRef.current.play({
      turnId,
      clips,
      loadClip: ({ index, signal }) =>
        blobOf(tutorService.voiceClip(id, turnId, index, { signal })),
      onState: (state) => {
        if (!mountedRef.current) return;
        if (dev) {
          console.debug(`[voice] clip state:`, state);
        }
        if (state.type === "waiting") {
          setSpeakingIndex(state.index);
        } else if (state.type === "playing") {
          setPreparing(false);
          setPhase("speaking");
          setSpeakingIndex(state.index);
          if (state.index === 0) {
            measure("voice.boardToFirstSound", "voice-board");
          }
        } else if (state.type === "failed") {
          // A failed clip still advances the reveal so the next part appears.
          setSpeakingIndex(state.index);
        } else if (state.type === "done") {
          setPreparing(false);
          setSpeakingIndex(null);
          setPhase("idle");
          if (state.failed) setSoundFailed(true);
        }
      },
    });
    return result;
  }, []);

  /** A whole reply in one clip: the board shows it in full while it plays. */
  const play = useCallback(
    (source) => {
      if (!source) return;
      stopPlayback();
      lastSourceRef.current = source;
      lastSegmentsRef.current = [];
      lastTurnRef.current = null;
      const token = playTokenRef.current;
      const audio = new Audio(source);
      audioRef.current = audio;
      const done = () => {
        if (!mountedRef.current || token !== playTokenRef.current) return;
        audioRef.current = null;
        setPhase("idle");
      };
      audio.onended = done;
      audio.onerror = () => {
        if (!mountedRef.current || token !== playTokenRef.current) return;
        setSoundFailed(true);
        done();
      };
      setPhase("speaking");
      audio.play().catch(() => {
        if (!mountedRef.current || token !== playTokenRef.current) return;
        setSoundFailed(true);
        done();
      });
    },
    [stopPlayback],
  );

  /**
   * The inline fallback for an older server: one clip per board part, so each
   * part is revealed when its voice starts.
   */
  const playSegments = useCallback(
    (segments) => {
      const list = (Array.isArray(segments) ? segments : []).filter(
        (clip) => clip?.audio,
      );
      stopPlayback();
      lastSourceRef.current = "";
      lastSegmentsRef.current = list;
      lastTurnRef.current = null;
      if (!list.length) {
        setPhase("idle");
        return;
      }
      const token = playTokenRef.current;
      let index = 0;
      setPhase("speaking");
      setSpeakingIndex(0);

      const startClip = () => {
        if (!mountedRef.current || token !== playTokenRef.current) return;
        if (index >= list.length) {
          setSpeakingIndex(null);
          setPhase("idle");
          return;
        }
        const audio = new Audio(list[index].audio);
        audioRef.current = audio;
        let settled = false;
        const advance = (ok = true) => {
          if (settled) return;
          settled = true;
          if (!mountedRef.current || token !== playTokenRef.current) return;
          audioRef.current = null;
          if (!ok) setSoundFailed(true);
          index += 1;
          if (index >= list.length) {
            setSpeakingIndex(null);
            setPhase("idle");
            return;
          }
          setSpeakingIndex(index);
          gapRef.current = setTimeout(startClip, SEGMENT_GAP_MS);
        };
        audio.onended = () => advance(true);
        audio.onerror = () => advance(false);
        audio.play().catch(() => advance(false));
      };

      startClip();
    },
    [stopPlayback],
  );

  const playReply = useCallback(
    (data, { sessionId: id } = {}) => {
      if (data?.audioPending) {
        lastTurnRef.current = {
          turnId: data.turnId,
          clips: data.clips || [],
        };
        lastSegmentsRef.current = [];
        lastSourceRef.current = "";
        playLazy({
          turnId: data.turnId,
          clips: data.clips || [],
          sessionId: id,
        });
      } else if (Array.isArray(data?.segments) && data.segments.length) {
        playSegments(data.segments);
      } else if (data?.audio) {
        play(data.audio);
      } else {
        stopPlayback();
        setPhase("idle");
      }
    },
    [play, playLazy, playSegments, stopPlayback],
  );

  const replayLast = useCallback(() => {
    const lastTurn = lastTurnRef.current;
    if (lastTurn?.turnId) {
      playLazy({
        turnId: lastTurn.turnId,
        clips: lastTurn.clips,
        sessionId: sessionRef.current?.id,
      });
    } else if (lastSegmentsRef.current.length) {
      playSegments(lastSegmentsRef.current);
    } else if (lastSourceRef.current) {
      play(lastSourceRef.current);
    }
  }, [play, playLazy, playSegments]);

  const showShortTap = useCallback(() => {
    setShortTap(true);
    if (shortTapTimerRef.current) clearTimeout(shortTapTimerRef.current);
    shortTapTimerRef.current = setTimeout(() => {
      shortTapTimerRef.current = null;
      if (mountedRef.current) setShortTap(false);
    }, SHORT_TAP_MS);
  }, []);

  const sendTurn = useCallback(
    async ({ blob, durationMs, text, mode: modeOverride } = {}) => {
      const id = sessionRef.current?.id;
      if (!id || phaseRef.current === "thinking") return null;
      const requestedMode = sessionRef.current?.source
        ? modeOverride || modeRef.current
        : "";
      stopPlayback({ reveal: false });
      setPhase("thinking");
      setError("");
      setLastSaid(
        text || blob ? { text: text || "", status: "sending", voice: !text } : null,
      );
      retryRef.current = { blob, durationMs, text, mode: modeOverride };
      setCanRetry(true);
      setPendingStudentText(text || "");
      mark("voice-upload");
      try {
        const data = unwrap(
          await tutorService.voiceTurn(id, {
            audio: blob,
            text,
            durationMs,
            lazy: true,
            mode: requestedMode,
          }),
        );
        if (!mountedRef.current) return null;
        retryRef.current = null;
        setCanRetry(false);
        const saidText = data.transcript || text || "";
        setLastSaid(
          saidText ? { text: saidText, status: "sent", voice: false } : null,
        );
        setPendingStudentText("");
        const at = new Date().toISOString();
        const said = {
          role: "student",
          text: saidText,
          at,
        };
        const tutor = {
          role: "tutor",
          text: data.spoken,
          spoken: data.spoken,
          lead: data.lead,
          emphasis: data.emphasis,
          blocks: data.blocks,
          followUp: data.followUp,
          options: data.options,
          questionType: data.questionType,
          stage: data.stage,
          mode: data.mode || "",
          wrapUp: Boolean(data.wrapUp),
          turnId: data.turnId,
          clips: data.clips || [],
          at,
        };
        if (data.mode === "guide" || data.mode === "explain") {
          modeRef.current = data.mode;
        }
        setSession((current) =>
          current
            ? {
                ...current,
                mode: data.mode || current.mode,
                allowedModes: data.allowedModes || current.allowedModes,
                explainBlockedUntil:
                  data.explainBlockedUntil === undefined
                    ? current.explainBlockedUntil
                    : data.explainBlockedUntil,
                explainReason:
                  data.explainReason === undefined
                    ? current.explainReason
                    : data.explainReason,
                messages: [
                  ...current.messages,
                  ...(saidText ? [said] : []),
                  tutor,
                ],
                creditsSpent:
                  (current.creditsSpent || 0) + (current.voice?.price || 0),
                voice: data.voice || current.voice,
              }
            : current,
        );
        setPhase("idle");
        mark("voice-board");
        playReply(data, { sessionId: id });
        return data;
      } catch (turnError) {
        if (mountedRef.current) {
          setPhase("idle");
          setPendingStudentText("");
          setLastSaid((current) =>
            current ? { ...current, status: "failed" } : current,
          );
          setError(
            modeErrorText(turnError) ||
              errorText(turnError) ||
              i18n.t("tutor:voice.errors.turn"),
          );
        }
        return null;
      }
    },
    [playReply, stopPlayback],
  );

  /** Hear first, judge second: a homework session's recording becomes words to check. */
  const hearTurn = useCallback(
    async ({ blob, durationMs } = {}) => {
      const id = sessionRef.current?.id;
      if (!id || ["thinking", "hearing"].includes(phaseRef.current)) return null;
      stopPlayback({ reveal: false });
      setPhase("hearing");
      setError("");
      setLastSaid(null);
      try {
        const data = unwrap(
          await tutorService.voiceTranscribe(id, { audio: blob, durationMs }),
        );
        if (!mountedRef.current) return null;
        setHeard({ text: data.transcript || "", id: Date.now() });
        setPhase("idle");
        return data;
      } catch (hearError) {
        if (mountedRef.current) {
          setPhase("idle");
          setError(errorText(hearError) || i18n.t("tutor:voice.errors.hear"));
        }
        return null;
      }
    },
    [stopPlayback],
  );

  /** The corrected words go as a typed turn, so the recording is never heard twice. */
  const confirmHeard = useCallback(
    (text) => {
      const words = String(text || "").trim();
      if (!words) return null;
      setHeard(null);
      return sendTurn({ text: words });
    },
    [sendTurn],
  );

  const sayAgain = useCallback(() => setHeard(null), []);

  /** One photo read happened: the launcher card behind the board must agree. */
  const noteHomeworkRead = useCallback((data = {}) => {
    setHomework((current) =>
      current
        ? {
            ...current,
            uploadsLeftToday: Math.max(0, Number(current.uploadsLeftToday || 0) - 1),
            balance: data?.balance || current.balance,
          }
        : current,
    );
  }, []);

  const finishListening = useCallback(
    async ({ cancelled = false } = {}) => {
      holdingRef.current = false;
      const recorder = recorderRef.current;
      if (!recorder || recorder.state === "inactive") {
        setPhase("idle");
        return;
      }
      const elapsed = Date.now() - startedAtRef.current;
      stopAutoStop();
      setListeningStartedAt(0);
      await new Promise((resolve) => {
        recorder.onstop = resolve;
        recorder.stop();
      });
      recorderRef.current = null;
      streamRef.current?.getAudioTracks().forEach((track) => {
        track.enabled = false;
      });
      const blob = new Blob(chunksRef.current, {
        type: recorder.mimeType || "audio/webm",
      });
      chunksRef.current = [];
      if (cancelled) {
        setPhase("idle");
        return;
      }
      if (elapsed < TAP_MS) {
        setPhase("idle");
        showShortTap();
        return;
      }
      if (sessionRef.current?.source) {
        await hearTurn({ blob, durationMs: elapsed });
        return;
      }
      await sendTurn({ blob, durationMs: elapsed });
    },
    [hearTurn, sendTurn, showShortTap, stopAutoStop],
  );

  const startListening = useCallback(async () => {
    if (recorderRef.current || ["thinking", "hearing"].includes(phaseRef.current)) return;
    if (heardRef.current) return;
    if (!sessionRef.current) return;
    if (sessionRef.current.voice?.canAsk === false) return;
    // Talking over the tutor stops the clip and shows the rest of the turn.
    stopPlayback();
    setError("");
    setLastSaid(null);
    setShortTap(false);
    retryRef.current = null;
    setCanRetry(false);
    holdingRef.current = true;
    mark("voice-press");
    const stream = streamRef.current || (await ensureMic());
    if (!mountedRef.current) return;
    if (!stream) {
      holdingRef.current = false;
      setPhase("idle");
      return;
    }
    if (!holdingRef.current) return;
    stream.getAudioTracks().forEach((track) => {
      track.enabled = true;
    });
    const mimeType = recorderMime();
    let recorder;
    try {
      recorder = new MediaRecorder(stream, {
        ...(mimeType ? { mimeType } : {}),
        audioBitsPerSecond: 24000,
      });
    } catch {
      // Speech needs far less than the default, but not every browser takes the option.
      recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    }
    chunksRef.current = [];
    recorder.ondataavailable = (event) => {
      if (event.data?.size) chunksRef.current.push(event.data);
    };
    recorderRef.current = recorder;
    startedAtRef.current = Date.now();
    recorder.start();
    setListeningStartedAt(startedAtRef.current);
    setPhase("listening");
    measure("voice.pressToRecording", "voice-press");
    const limit = Math.max(5, Number(home?.voice?.listenSeconds) || 30);
    autoStopRef.current = setTimeout(() => {
      if (recorderRef.current) finishListening();
    }, limit * 1000);
  }, [ensureMic, finishListening, home?.voice?.listenSeconds, stopPlayback]);

  const answerByText = useCallback(
    (text) => {
      const answer = String(text || "").trim();
      if (!answer || phaseRef.current === "thinking") return null;
      if (sessionRef.current?.voice?.canAsk === false) return null;
      return sendTurn({ text: answer });
    },
    [sendTurn],
  );

  const retrySend = useCallback(() => {
    const pending = retryRef.current;
    if (!pending) return null;
    return sendTurn(pending);
  }, [sendTurn]);

  /** Tapping Guide changes only the next spoken turn; Explain asks for a solution now. */
  const chooseMode = useCallback((value) => {
    const next = value === "explain" ? "explain" : "guide";
    modeRef.current = next;
    setSession((current) =>
      current?.source ? { ...current, mode: next } : current,
    );
  }, []);

  const requestExplain = useCallback(() => {
    const current = sessionRef.current;
    if (!current?.source || current.mode === "explain") return null;
    if (!(current.allowedModes || []).includes("explain")) return null;
    if (phaseRef.current === "thinking") return null;
    return sendTurn({ mode: "explain" });
  }, [sendTurn]);

  const stopListening = useCallback(() => finishListening(), [finishListening]);
  const cancelListening = useCallback(
    () => finishListening({ cancelled: true }),
    [finishListening],
  );

  startListeningRef.current = startListening;
  stopListeningRef.current = stopListening;
  cancelListeningRef.current = cancelListening;

  useEffect(() => {
    let hiddenTimer = null;
    const onVisibility = () => {
      if (document.hidden) {
        hiddenTimer = setTimeout(() => {
          if (recorderRef.current) {
            holdingRef.current = false;
            try {
              recorderRef.current.stop();
            } catch {
              /* the recorder may already be gone */
            }
            recorderRef.current = null;
            chunksRef.current = [];
            setPhase("idle");
            setListeningStartedAt(0);
          }
          releaseMic();
        }, HIDDEN_RELEASE_MS);
      } else if (hiddenTimer) {
        clearTimeout(hiddenTimer);
        hiddenTimer = null;
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      if (hiddenTimer) clearTimeout(hiddenTimer);
    };
  }, [releaseMic]);

  /**
   * Hold Control anywhere on the board to speak. Any other key while it is held
   * means the student is using a shortcut (Ctrl+C, Ctrl+Tab), so the press is
   * thrown away instead of sent. The listeners attach once per session and read
   * the current state from refs.
   */
  const sessionActive = Boolean(session);
  useEffect(() => {
    if (!sessionActive) return undefined;
    const interactive = (target) =>
      Boolean(
        target?.closest?.(
          'input, textarea, select, [contenteditable="true"], button, a, [role="dialog"]',
        ),
      );
    const release = () => {
      const { cancelled } = ctrlRef.current;
      ctrlRef.current = { held: false, cancelled: false };
      if (cancelled) cancelListeningRef.current?.();
      else stopListeningRef.current?.();
    };
    const onKeyDown = (event) => {
      const toggleMode = tapModeRef.current;
      const talkKey =
        event.key === "Control" ||
        (toggleMode && (event.key === " " || event.key === "Enter"));
      if (!talkKey) {
        if (ctrlRef.current.held) ctrlRef.current.cancelled = true;
        return;
      }
      if (event.repeat || interactive(event.target)) return;
      if (toggleMode && event.key !== "Control") {
        event.preventDefault();
        if (holdingRef.current) stopListeningRef.current?.();
        else startListeningRef.current?.();
        return;
      }
      if (ctrlRef.current.held) return;
      if (
        ["thinking", "hearing"].includes(phaseRef.current) ||
        heardRef.current ||
        sessionRef.current?.voice?.canAsk === false
      ) {
        return;
      }
      ctrlRef.current = { held: true, cancelled: false };
      startListeningRef.current?.();
    };
    const onKeyUp = (event) => {
      if (event.key === "Control" && ctrlRef.current.held) release();
    };
    const onBlur = () => {
      if (ctrlRef.current.held) release();
      else if (holdingRef.current) stopListeningRef.current?.();
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      ctrlRef.current = { held: false, cancelled: false };
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [sessionActive]);

  /** A fresh session adopts the board the server just saved and plays its opening. */
  const adoptSession = useCallback(
    (data) => {
      if (!mountedRef.current) return;
      setSession(data);
      modeRef.current = data.mode === "explain" ? "explain" : "guide";
      setLastSaid(null);
      setHeard(null);
      lastSegmentsRef.current = [];
      lastSourceRef.current = "";
      lastTurnRef.current = {
        turnId: data.turnId,
        clips: data.clips || [],
      };
      setPhase("idle");
      mark("voice-board");
      playReply(data, { sessionId: data.id });
    },
    [playReply],
  );

  const startSession = useCallback(
    async (lessonId) => {
      if (!subjectId || !lessonId || starting) return null;
      setStarting(true);
      setError("");
      if (!textOnlyRef.current) await ensureMic();
      try {
        const data = unwrap(
          await tutorService.startVoiceSession({
            subjectId,
            lessonId,
            language: i18n.language,
            audio: "lazy",
          }),
        );
        adoptSession(data);
        return data;
      } catch (startError) {
        if (mountedRef.current)
          setError(errorText(startError) || i18n.t("tutor:voice.errors.start"));
        return null;
      } finally {
        if (mountedRef.current) setStarting(false);
      }
    },
    [adoptSession, ensureMic, starting, subjectId],
  );

  /**
   * A voice session about the photo the child just had read. No language is
   * sent: the session keeps the homework's own language for hearing and speech.
   */
  const startSourceSession = useCallback(
    async (homeworkSessionId) => {
      if (!homeworkSessionId || starting) return null;
      setStarting(true);
      setError("");
      if (!textOnlyRef.current) await ensureMic();
      try {
        const data = unwrap(
          await tutorService.startVoiceSession({
            homeworkSessionId,
            audio: "lazy",
          }),
        );
        adoptSession(data);
        return data;
      } catch (startError) {
        if (mountedRef.current)
          setError(errorText(startError) || i18n.t("tutor:voice.errors.start"));
        return null;
      } finally {
        if (mountedRef.current) setStarting(false);
      }
    },
    [adoptSession, ensureMic, starting],
  );

  /**
   * A voice session about a finished class lesson. The server answers only from
   * the words the teacher showed the class, never from the teacher notes or keys.
   */
  const startLessonSourceSession = useCallback(
    async (liveSessionId) => {
      if (!liveSessionId || starting) return null;
      setStarting(true);
      setError("");
      if (!textOnlyRef.current) await ensureMic();
      try {
        const data = unwrap(
          await tutorService.startVoiceSession({
            liveSessionId,
            language: i18n.language,
            audio: "lazy",
          }),
        );
        adoptSession(data);
        return data;
      } catch (startError) {
        if (mountedRef.current) {
          const code = startError?.response?.data?.code;
          setError(
            code === "HOMEWORK_LESSON_NOT_FOUND"
              ? i18n.t("tutor:voice.lessonSource.notFound")
              : errorText(startError) || i18n.t("tutor:voice.errors.start"),
          );
        }
        return null;
      } finally {
        if (mountedRef.current) setStarting(false);
      }
    },
    [adoptSession, ensureMic, starting],
  );

  const resumeSession = useCallback(
    async (activeId) => {
      if (!activeId || starting) return null;
      setStarting(true);
      setError("");
      if (!textOnlyRef.current) await ensureMic();
      try {
        const data = unwrap(await tutorService.voiceSession(activeId));
        if (!mountedRef.current) return null;
        setSession(data);
        setHeard(null);
        const lastStudent = [...(data.messages || [])]
          .reverse()
          .find((message) => message.role === "student");
        setLastSaid(
          lastStudent?.text
            ? { text: lastStudent.text, status: "sent", voice: false }
            : null,
        );
        const lastTutor = [...(data.messages || [])]
          .reverse()
          .find((message) => message.role === "tutor");
        lastTurnRef.current = lastTutor?.turnId
          ? { turnId: lastTutor.turnId, clips: lastTutor.clips || [] }
          : null;
        lastSegmentsRef.current = [];
        lastSourceRef.current = "";
        setPhase("idle");
        return data;
      } catch (resumeError) {
        if (mountedRef.current) {
          setError(errorText(resumeError) || i18n.t("tutor:voice.errors.load"));
        }
        return null;
      } finally {
        if (mountedRef.current) setStarting(false);
      }
    },
    [ensureMic, starting],
  );

  const endActiveSession = useCallback(async (activeId) => {
    if (!activeId) return null;
    try {
      await tutorService.endVoiceSession(activeId);
      setHome((current) =>
        current ? { ...current, activeSession: null } : current,
      );
      return true;
    } catch {
      return false;
    }
  }, []);

  const leaveSession = useCallback(async () => {
    const id = session?.id;
    stopAutoStop();
    holdingRef.current = false;
    ctrlRef.current = { held: false, cancelled: false };
    stopPlayback({ reveal: false });
    queueRef.current?.clear();
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.onstop = null;
      recorderRef.current.stop();
    }
    recorderRef.current = null;
    chunksRef.current = [];
    streamRef.current?.getAudioTracks().forEach((track) => {
      track.enabled = false;
    });
    releaseMic();
    retryRef.current = null;
    setCanRetry(false);
    setPhase("idle");
    setPreparing(false);
    setListeningStartedAt(0);
    setSession(null);
    setLastSaid(null);
    setHeard(null);
    if (!id) return;
    try {
      const data = unwrap(await tutorService.endVoiceSession(id));
      if (data?.voice) {
        setHome((current) =>
          current
            ? { ...current, voice: { ...current.voice, wallet: data.voice } }
            : current,
        );
      }
    } catch {
      /* the session is closed on the server at logout */
    }
  }, [releaseMic, session?.id, stopAutoStop, stopPlayback]);

  const chooseSubject = useCallback((id) => {
    setError("");
    setSubjectId(id);
  }, []);

  const setTapToToggle = useCallback((value) => {
    const next = Boolean(value);
    setTapToToggleState(next);
    try {
      localStorage.setItem(TAP_MODE_KEY, next ? "1" : "0");
    } catch {
      /* a private window may refuse storage */
    }
  }, []);

  const replay = useCallback(() => {
    replayLast();
  }, [replayLast]);

  return {
    home,
    homework,
    reviewLessons,
    reviewLoading,
    loading,
    outlineLoading,
    subjectId,
    session,
    starting,
    error,
    phase,
    preparing,
    speakingIndex,
    listeningStartedAt,
    listenSeconds: home?.voice?.listenSeconds || 30,
    shortTap,
    soundFailed,
    micStatus,
    micOpen,
    canRecord,
    textOnly,
    tapToToggle,
    setTapToToggle,
    canRetry,
    pendingStudentText,
    lastSaid,
    heard,
    chooseSubject,
    startSession,
    startSourceSession,
    startLessonSourceSession,
    resumeSession,
    endActiveSession,
    leaveSession,
    startListening,
    stopListening,
    cancelListening,
    answerByText,
    retrySend,
    confirmHeard,
    sayAgain,
    chooseMode,
    requestExplain,
    noteHomeworkRead,
    replay,
    stopPlayback,
    checkMic,
    dismissError: () => setError(""),
    dismissSoundFailed: () => setSoundFailed(false),
  };
};
