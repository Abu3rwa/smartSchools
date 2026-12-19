import { useCallback, useEffect, useRef, useState } from "react";
import api from "../config/api";

const socketUrl = () => {
  const base = new URL(api.defaults.baseURL || "/api", window.location.href);
  base.protocol = base.protocol === "https:" ? "wss:" : "ws:";
  base.pathname = `${base.pathname.replace(/\/api\/?$/, "").replace(/\/$/, "")}/ws/live-lessons`;
  base.search = "";
  return base.toString();
};

// Every client used to retry on the same fixed timer, so a server restart turned
// into a thundering herd and a permanently dead token retried forever.
const RECONNECT_BASE_MS = 500;
const RECONNECT_MAX_MS = 15000;
// After this many quick tries the hook keeps trying every RECONNECT_MAX_MS instead of giving
// up: a phone on a weak connection can be offline for minutes in the middle of a lesson.
const QUIET_RECONNECT_AFTER = 12;

const EMPTY_SIGNALS = { stuck: [], tooFast: [] };

export default function useLiveLessonSocket(sessionId, role) {
  const socketRef = useRef(null);
  const pendingRef = useRef(new Map());
  // Voice has its own acknowledgements and listeners so a voice problem never shows up as a
  // lesson error, and lesson code never has to know about voice messages.
  const voicePendingRef = useRef(new Map());
  const voiceListenersRef = useRef(new Set());
  const lastCursorMoveAtRef = useRef(0);
  const [connection, setConnection] = useState("connecting");
  const [state, setState] = useState(null);
  const [error, setError] = useState("");
  const [roster, setRoster] = useState([]);
  // The teacher's live answer panel: who answered the slide on screen and what they chose.
  const [answerSummary, setAnswerSummary] = useState(null);
  const [signals, setSignals] = useState(EMPTY_SIGNALS);
  const currentSlideIdRef = useRef(null);
  // Slide content by key: the server sends each slide once and then only its key.
  const slideCacheRef = useRef(new Map());
  const [teacherOnline, setTeacherOnline] = useState(true);
  const [sessionJoined, setSessionJoined] = useState(false);
  const [cursorSpotlight, setCursorSpotlight] = useState({
    enabled: false,
    visible: false,
    x: null,
    y: null,
  });

  useEffect(() => {
    if (!sessionId) return undefined;
    let disposed = false;
    let reconnectTimer;
    let heartbeatTimer;
    let socket;
    let reconnectAttempt = 0;
    const pendingRequests = pendingRef.current;
    const voicePendingRequests = voicePendingRef.current;
    const rejectVoicePending = () => {
      for (const pending of voicePendingRequests.values()) {
        window.clearTimeout(pending.timeout);
        pending.reject(new Error("Lesson connection closed."));
      }
      voicePendingRequests.clear();
    };

    const scheduleReconnect = (fixedDelayMs) => {
      if (disposed) return;
      window.clearTimeout(reconnectTimer);
      reconnectAttempt += 1;
      if (reconnectAttempt > QUIET_RECONNECT_AFTER) {
        setError("The lesson connection dropped. Still trying to reconnect…");
      }
      const backoff = fixedDelayMs
        ?? Math.min(RECONNECT_MAX_MS, RECONNECT_BASE_MS * 2 ** (reconnectAttempt - 1));
      const jitter = Math.round(Math.random() * Math.min(500, backoff));
      setConnection("reconnecting");
      reconnectTimer = window.setTimeout(connect, backoff + jitter);
    };

    const connect = () => {
      if (disposed) return;
      setSessionJoined(false);
      const token = localStorage.getItem("token");
      const currentSocket = new WebSocket(socketUrl());
      setConnection("connecting");
      socket = currentSocket;
      socketRef.current = currentSocket;
      currentSocket.addEventListener("open", () => {
        if (!token) {
          disposed = true;
          setConnection("closed");
          setError("Your login session has expired. Sign in again.");
          currentSocket.close();
          return;
        }
        currentSocket.send(JSON.stringify({ type: "auth", token }));
      });
      currentSocket.addEventListener("message", (event) => {
        let message;
        try {
          message = JSON.parse(event.data);
        } catch {
          setError("Received an invalid lesson update.");
          return;
        }
        if (message.type === "authenticated") {
          reconnectAttempt = 0;
          setConnection("connected");
          currentSocket.send(JSON.stringify({ type: "join", sessionId, caps: ["slideCache"] }));
          currentSocket.__reportedAway = false;
          if (role === "student" && document.visibilityState === "hidden") {
            window.setTimeout(() => emitPresence(true), 0);
          }
          heartbeatTimer = window.setInterval(() => {
            if (currentSocket.readyState === WebSocket.OPEN) {
              currentSocket.send(JSON.stringify({
                type: "action",
                action: "presence:ping",
                requestId: `ping-${Date.now()}`,
              }));
            }
          }, 5000);
        } else if (message.type === "joined") {
          currentSocket.__joinedSession = true;
          setSessionJoined(true);
        } else if (message.type === "cursor:spotlight") {
          setCursorSpotlight(message.data);
        } else if (message.type === "voice:ack") {
          const pending = voicePendingRequests.get(message.requestId);
          if (pending) {
            voicePendingRequests.delete(message.requestId);
            window.clearTimeout(pending.timeout);
            if (message.ok) pending.resolve(message.data || {});
            else {
              const failure = new Error(message.error?.message || "Lesson voice request failed.");
              failure.code = message.error?.code || "VOICE_FAILED";
              pending.reject(failure);
            }
          }
        } else if (message.type === "rtc" || String(message.type).startsWith("voice:")) {
          for (const listener of voiceListenersRef.current) listener(message);
        } else if (message.type === "ack") {
          const pending = pendingRef.current.get(message.requestId);
          if (pending) {
            pendingRef.current.delete(message.requestId);
            window.clearTimeout(pending.timeout);
            if (message.ok) pending.resolve(message.data || {});
            else {
              const text = message.error?.message || "Lesson action failed.";
              setError(text);
              pending.reject(new Error(text));
            }
          }
        } else if (message.type === "session:state" || message.type === "teacher:state") {
          const data = message.data || {};
          if (data.slideKey) {
            if (data.slide) {
              slideCacheRef.current.set(data.slideKey, data.slide);
            } else if (slideCacheRef.current.has(data.slideKey)) {
              data.slide = slideCacheRef.current.get(data.slideKey);
            } else {
              // A key we never stored: ask for the full state once instead of showing nothing.
              currentSocket.send(JSON.stringify({
                type: "action",
                action: "state:resync",
                requestId: `resync-${Date.now()}`,
              }));
              return;
            }
          }
          if (typeof data.teacherOnline === "boolean") setTeacherOnline(data.teacherOnline);
          setState(data);
          setRoster(message.data.roster || []);
          currentSlideIdRef.current = message.data?.slide?._id ? String(message.data.slide._id) : null;
          if (message.type === "teacher:state") {
            setAnswerSummary(message.data.answerSummary ?? null);
            if (message.data.signals) setSignals(message.data.signals);
          }
          setError("");
        } else if (message.type === "signals:update") {
          setSignals(message.data || EMPTY_SIGNALS);
        } else if (message.type === "teacher:presence") {
          setTeacherOnline(message.data?.online !== false);
        } else if (message.type === "answers:update") {
          // A late update for a slide the teacher already left must not replace the new one.
          if (message.data && String(message.data.slideId) === currentSlideIdRef.current) {
            setAnswerSummary(message.data);
          }
        } else if (message.type === "roster:update") {
          setRoster(message.data?.roster || []);
        } else if (message.type === "results:revealed") {
          setState((previous) => previous ? {
            ...previous,
            revealed: true,
            myIsCorrect: message.data.myIsCorrect,
            questionOpen: false,
          } : previous);
        } else if (message.type === "session:ended") {
          setState((previous) => previous ? { ...previous, status: "ended" } : previous);
        } else if (message.type === "session:deleted") {
          disposed = true;
          setConnection("closed");
          setError("This live session was deleted by the teacher.");
          currentSocket.close(4004, "Live session deleted");
        }
      });
      currentSocket.addEventListener("close", (event) => {
        window.clearInterval(heartbeatTimer);
        currentSocket.__joinedSession = false;
        setSessionJoined(false);
        rejectVoicePending();
        setCursorSpotlight({
          enabled: false,
          visible: false,
          x: null,
          y: null,
        });
        if (
          event.code === 1008 &&
          ["Unauthorized", "Authentication timeout"].includes(event.reason)
        ) {
          setConnection("reconnecting");
          setError("Refreshing your login before reconnecting to the lesson…");
          void (async () => {
            try {
              let latestToken = localStorage.getItem("token");
              if (!latestToken) throw new Error("Your login session has expired.");
              if (latestToken === token) {
                await api.get("/auth/me");
                latestToken = localStorage.getItem("token");
              }
              if (!latestToken) {
                throw new Error("Your login session has expired. Sign in again.");
              }
              if (latestToken === token && event.reason === "Unauthorized") {
                throw new Error("Your login session could not be refreshed. Sign in again.");
              }
              if (disposed) return;
              scheduleReconnect(event.reason === "Authentication timeout" ? 2500 : 250);
            } catch (refreshError) {
              if (disposed) return;
              if (
                event.reason === "Authentication timeout" &&
                (!refreshError.response || refreshError.response.status >= 500)
              ) {
                setError("The server is temporarily unavailable. Retrying the lesson connection…");
                scheduleReconnect(2500);
                return;
              }
              disposed = true;
              setConnection("closed");
              setError(refreshError.message || "Could not refresh your login. Sign in again.");
            }
          })();
          return;
        }
        if (event.code === 1008 || event.code === 4004) {
          disposed = true;
          setConnection("closed");
          if (event.code === 1008) setError("Your access to this live lesson is no longer valid.");
        }
        scheduleReconnect();
      });
      currentSocket.addEventListener("error", () => {
        setError("The live lesson connection was interrupted. Reconnecting…");
      });
    };
    connect();

    const emitPresence = (away) => {
      if (role !== "student" || socketRef.current?.readyState !== WebSocket.OPEN) return;
      if (socketRef.current.__reportedAway === away) return;
      socketRef.current.__reportedAway = away;
      const requestId = `presence-${Date.now()}`;
      socketRef.current.send(JSON.stringify({
        type: "action",
        action: away ? "presence:away" : "presence:back",
        data: { reason: away ? "visibility_hidden" : "visibility_visible" },
        requestId,
      }));
    };
    // A phone that comes back online or back to the lesson tab reconnects at once instead of
    // waiting out the backoff.
    const reconnectNow = () => {
      if (disposed) return;
      const current = socketRef.current;
      if (current && (current.readyState === WebSocket.OPEN || current.readyState === WebSocket.CONNECTING)) return;
      window.clearTimeout(reconnectTimer);
      reconnectAttempt = 0;
      connect();
    };
    const onVisibility = () => {
      emitPresence(document.visibilityState === "hidden");
      if (document.visibilityState === "visible") reconnectNow();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("online", reconnectNow);

    return () => {
      disposed = true;
      window.clearTimeout(reconnectTimer);
      window.clearInterval(heartbeatTimer);
      setSessionJoined(false);
      setCursorSpotlight({
        enabled: false,
        visible: false,
        x: null,
        y: null,
      });
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("online", reconnectNow);
      socket?.close();
      for (const pending of pendingRequests.values()) {
        window.clearTimeout(pending.timeout);
        pending.reject(new Error("Lesson connection closed."));
      }
      pendingRequests.clear();
      rejectVoicePending();
    };
  }, [sessionId, role]);

  const sendVoice = useCallback((action, data = {}) => {
    const socket = socketRef.current;
    if (!socket?.__joinedSession || socket.readyState !== WebSocket.OPEN) {
      return Promise.reject(Object.assign(new Error("Waiting for the lesson connection."), { code: "NOT_CONNECTED" }));
    }
    const requestId = `voice-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    return new Promise((resolve, reject) => {
      const timeout = window.setTimeout(() => {
        voicePendingRef.current.delete(requestId);
        reject(Object.assign(new Error("The voice request timed out."), { code: "TIMEOUT" }));
      }, 8000);
      voicePendingRef.current.set(requestId, { resolve, reject, timeout });
      socket.send(JSON.stringify({ type: "voice", action, data, requestId }));
    });
  }, []);

  const sendRtc = useCallback((to, signal) => {
    const socket = socketRef.current;
    if (!socket?.__joinedSession || socket.readyState !== WebSocket.OPEN) return false;
    socket.send(JSON.stringify({ type: "rtc", to, signal }));
    return true;
  }, []);

  const subscribeVoice = useCallback((listener) => {
    voiceListenersRef.current.add(listener);
    return () => voiceListenersRef.current.delete(listener);
  }, []);

  const sendAction = useCallback((action, data = {}) => {
    const socket = socketRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      return Promise.reject(new Error("Waiting for the lesson connection."));
    }
    const requestId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    return new Promise((resolve, reject) => {
      const timeout = window.setTimeout(() => {
        pendingRef.current.delete(requestId);
        reject(new Error("The lesson action timed out. Please try again."));
      }, 8000);
      pendingRef.current.set(requestId, { resolve, reject, timeout });
      socket.send(JSON.stringify({ type: "action", action, data, requestId }));
    });
  }, []);

  const sendCursor = useCallback((action, data = {}) => {
    const socket = socketRef.current;
    if (
      role !== "teacher" ||
      !socket?.__joinedSession ||
      socket.readyState !== WebSocket.OPEN
    ) {
      return false;
    }
    if (action === "move") {
      const now = Date.now();
      if (now - lastCursorMoveAtRef.current < 33) return false;
      lastCursorMoveAtRef.current = now;
    }
    socket.send(JSON.stringify({ type: "cursor", action, data }));
    if (action === "toggle" && typeof data.enabled === "boolean") {
      setCursorSpotlight({
        enabled: data.enabled,
        visible: false,
        x: null,
        y: null,
      });
    } else if (action === "move") {
      setCursorSpotlight((current) =>
        current.enabled
          ? { ...current, visible: true, x: data.x, y: data.y }
          : current,
      );
    } else if (action === "hide") {
      setCursorSpotlight((current) =>
        current.enabled
          ? { ...current, visible: false, x: null, y: null }
          : current,
      );
    }
    return true;
  }, [role]);

  return {
    state,
    roster,
    answerSummary,
    signals,
    teacherOnline,
    connection,
    error,
    sendAction,
    sendCursor,
    sendVoice,
    sendRtc,
    subscribeVoice,
    cursorSpotlight,
    sessionJoined,
  };
}
