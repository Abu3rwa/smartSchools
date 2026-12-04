import { useCallback, useEffect, useRef, useState } from "react";
import { createVoiceController, createVoicePeerId } from "./liveLessonVoiceController.js";
import { voiceChip } from "./liveLessonVoiceChip.js";

const EMPTY_SNAPSHOT = {
  links: {},
  micStatus: "off",
  micMuted: false,
  speaking: {},
  playbackBlocked: false,
  signalFailed: false,
  videos: {},
  localVideo: null,
  cameraStatus: "off",
};
// Once one of these is reached, this page stops taking part in voice until it reloads.
// "full" is not final: a place frees up when another student leaves.
const FINAL_AVAILABILITY = new Set(["unavailable", "unsupported", "replaced", "closed"]);
// A full room is asked again quietly at this rhythm while the page stays open.
const VOICE_FULL_RETRY_MS = 30000;

// A teacher who muted themselves during a lesson stays muted after a refresh; the automatic
// turn-on at Start only applies while they have not asked for mute.
const mutedChoiceKey = (sessionId) => `liveLessonVoice.muted.${sessionId}`;
const readMutedChoice = (sessionId) => {
  try {
    return window.sessionStorage.getItem(mutedChoiceKey(sessionId)) === "1";
  } catch {
    return false;
  }
};

// Debug switch for strict-network testing: append ?voiceRelay=1 to the lesson address (or set
// localStorage liveLessonVoice.relayOnly="1"). The page then only accepts relayed (TURN)
// connections, proving the relay path works. Normal pages never set either.
const readRelayOnly = () => {
  try {
    if (new URLSearchParams(window.location.search).get("voiceRelay") === "1") return true;
    return window.localStorage.getItem("liveLessonVoice.relayOnly") === "1";
  } catch {
    return false;
  }
};
const writeMutedChoice = (sessionId, muted) => {
  try {
    if (muted) window.sessionStorage.setItem(mutedChoiceKey(sessionId), "1");
    else window.sessionStorage.removeItem(mutedChoiceKey(sessionId));
  } catch {
    // Storage can be blocked; the mute still works for this page.
  }
};

// Audio lives outside React, at the end of <body>, so slide changes, layout switches and
// fullscreen can never remount it and cut the sound.
const createAudioElement = () => {
  const audio = document.createElement("audio");
  audio.autoplay = true;
  audio.hidden = true;
  audio.setAttribute("playsinline", "");
  document.body.appendChild(audio);
  return audio;
};

const browserSupportsVoice = () =>
  typeof window !== "undefined" && typeof window.RTCPeerConnection === "function";

// Lesson video needs the same peer connection plus a camera device.
const browserSupportsCamera = () =>
  browserSupportsVoice() && typeof navigator !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia);

const availabilityForError = (code) => {
  if (code === "VOICE_UNAVAILABLE" || code === "FORBIDDEN") return "unavailable";
  if (code === "VOICE_FULL") return "full";
  if (code === "SESSION_ENDED") return "closed";
  // The lesson socket dropped while asking; the next reconnect asks again.
  if (code === "NOT_CONNECTED" || code === "TIMEOUT") return "checking";
  return "error";
};

export default function useLiveLessonVoice({
  role,
  sessionId,
  sessionStatus,
  sessionJoined,
  sendVoice,
  sendRtc,
  subscribeVoice,
}) {
  const takesPart = role === "teacher" || role === "student";
  const controllerRef = useRef(null);
  const availabilityRef = useRef("checking");
  const micAttemptedRef = useRef(false);
  const micBusyRef = useRef(false);
  const mutedChoiceRef = useRef(false);
  const previousEnabledRef = useRef(false);
  const studentAllowedRef = useRef(false);
  const [availability, setAvailabilityState] = useState("checking");
  const [voiceState, setVoiceState] = useState(null);
  const [snapshot, setSnapshot] = useState(EMPTY_SNAPSHOT);
  const [helloCount, setHelloCount] = useState(0);
  const [micBusy, setMicBusy] = useState(false);
  const [cameraBusy, setCameraBusy] = useState(false);
  const [cameraPermission, setCameraPermission] = useState("unknown");
  const [cameraCardDismissed, setCameraCardDismissed] = useState(false);
  const cameraBusyRef = useRef(false);
  // The teacher's "on" for a student camera starts it once; a failure waits for a tap.
  const cameraAttemptRef = useRef(false);
  // Set when the student switches their own camera off, so the report carries byStudent.
  const cameraReportRef = useRef(null);
  const wantedCameraRef = useRef(false);
  const permissionSentRef = useRef({ state: null, hello: -1 });

  const setAvailability = useCallback((value) => {
    availabilityRef.current = value;
    setAvailabilityState(value);
  }, []);

  const supported = browserSupportsVoice();

  useEffect(() => {
    mutedChoiceRef.current = readMutedChoice(sessionId);
  }, [sessionId]);

  useEffect(() => {
    if (!takesPart || !sessionId || !supported) return undefined;
    const mediaDevices = navigator.mediaDevices;
    const controller = createVoiceController({
      role,
      peerId: createVoicePeerId(),
      relayOnly: readRelayOnly(),
      sendRtc,
      createPeerConnection: (config) => new window.RTCPeerConnection(config),
      createMediaStream: (tracks) => new window.MediaStream(tracks),
      createAudioElement,
      getUserMedia: mediaDevices?.getUserMedia ? (constraints) => mediaDevices.getUserMedia(constraints) : null,
      isSecureContext: window.isSecureContext !== false,
      setTimer: (callback, ms) => window.setTimeout(callback, ms),
      clearTimer: (timer) => window.clearTimeout(timer),
      createAudioContext: () => {
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        return AudioContextClass ? new AudioContextClass() : null;
      },
      setInterval: (callback, ms) => window.setInterval(callback, ms),
      clearInterval: (timer) => window.clearInterval(timer),
      onUpdate: setSnapshot,
    });
    controllerRef.current = controller;
    const unsubscribe = subscribeVoice((message) => {
      if (message.type === "voice:state") {
        setVoiceState(message.data);
        controller.handleState(message.data);
      } else if (message.type === "rtc") {
        void controller.handleSignal(message.from, message.signal);
      } else if (message.type === "voice:replaced" || message.type === "voice:closed") {
        controller.closeAll();
        setSnapshot(EMPTY_SNAPSHOT);
        setAvailability(message.type === "voice:replaced" ? "replaced" : "closed");
      }
      // voice:error (for example PEER_GONE while the other side reconnects) needs no action:
      // the next voice:state says who is connected and the teacher re-offers from there.
    });
    return () => {
      unsubscribe();
      controller.closeAll();
      controllerRef.current = null;
      micAttemptedRef.current = false;
      setAvailability("checking");
      setVoiceState(null);
      setSnapshot(EMPTY_SNAPSHOT);
    };
  }, [takesPart, supported, role, sessionId, sendRtc, subscribeVoice, setAvailability]);

  // Safari only lets a page create or resume its audio context inside a gesture. Any tap on the
  // page counts, so the speaking indicator is ready without an extra button.
  useEffect(() => {
    if (!takesPart || !sessionId) return undefined;
    const unlock = () => controllerRef.current?.unlockAudio();
    document.addEventListener("pointerdown", unlock, { passive: true });
    return () => document.removeEventListener("pointerdown", unlock);
  }, [takesPart, sessionId]);

  // iOS freezes the page on lock or app switch. On return, a voice connection that is still
  // down asks the teacher's browser for a fresh negotiation right away, and a camera the
  // teacher still wants restarts if the phone paused or ended it.
  useEffect(() => {
    if (!takesPart || !sessionId) return undefined;
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      const controller = controllerRef.current;
      controller?.requestRestartIfNeeded();
      if (!controller || !wantedCameraRef.current) return;
      if (!controller.hasCamera()) {
        cameraAttemptRef.current = true;
        void controller.startCamera();
      } else if (controller.snapshot().cameraStatus === "paused") {
        cameraAttemptRef.current = true;
        void controller.stopCamera().then(() => controller.startCamera());
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [takesPart, sessionId]);

  const joinVoice = useCallback(async () => {
    const controller = controllerRef.current;
    if (!controller) throw Object.assign(new Error("Voice is not ready yet."), { code: "NOT_CONNECTED" });
    // The capability tells the teacher's browser to add a video channel; old tabs never send it.
    const result = await sendVoice("hello", {
      peerId: controller.peerId,
      capabilities: { video: supported },
    });
    return { controller, result };
  }, [sendVoice, supported]);

  const acceptVoice = useCallback(({ controller, result }) => {
    controller.setIceServers(result.iceServers);
    setAvailability("available");
    setHelloCount((count) => count + 1);
    // After a redeploy or a socket drop the link may have died while signaling was away.
    controller.requestRestartIfNeeded();
  }, [setAvailability]);

  // Every (re)join of the lesson socket re-introduces this page with the same connection id,
  // so a dropped WebSocket does not interrupt audio that is still flowing between browsers.
  useEffect(() => {
    if (!takesPart || !sessionJoined || !controllerRef.current) return undefined;
    if (FINAL_AVAILABILITY.has(availabilityRef.current)) return undefined;
    let cancelled = false;
    joinVoice()
      .then((joined) => {
        if (!cancelled) acceptVoice(joined);
      })
      .catch((error) => {
        if (!cancelled) setAvailability(availabilityForError(error.code));
      });
    return () => {
      cancelled = true;
    };
  }, [takesPart, sessionJoined, joinVoice, acceptVoice, setAvailability]);

  // A full room frees up when another student leaves; keep asking until a place opens.
  useEffect(() => {
    if (!takesPart || !sessionJoined || availability !== "full") return undefined;
    const retry = () => {
      joinVoice().then(acceptVoice).catch((error) => setAvailability(availabilityForError(error.code)));
    };
    const timer = window.setInterval(retry, VOICE_FULL_RETRY_MS);
    return () => window.clearInterval(timer);
  }, [takesPart, sessionJoined, availability, joinVoice, acceptVoice, setAvailability]);

  const startTeacherMic = useCallback(async () => {
    micAttemptedRef.current = true;
    mutedChoiceRef.current = false;
    writeMutedChoice(sessionId, false);
    await controllerRef.current?.startMic();
  }, [sessionId]);

  // One button does both: mute/unmute an open mic, otherwise ask for it. The choice is
  // remembered so the automatic turn-on at Start respects an explicit mute.
  const toggleMic = useCallback(async () => {
    const controller = controllerRef.current;
    if (!controller || micBusyRef.current) return;
    micBusyRef.current = true;
    setMicBusy(true);
    try {
      const current = controller.snapshot();
      if (current.micStatus === "on") {
        const nextMuted = !current.micMuted;
        mutedChoiceRef.current = nextMuted;
        writeMutedChoice(sessionId, nextMuted);
        controller.setMicMuted(nextMuted);
      } else {
        micAttemptedRef.current = true;
        mutedChoiceRef.current = false;
        writeMutedChoice(sessionId, false);
        await controller.startMic();
      }
    } finally {
      micBusyRef.current = false;
      setMicBusy(false);
    }
  }, [sessionId]);

  // The student's version: the browser asks for the device only after the teacher allows and
  // the student taps, and tapping again just mutes. The check after the permission prompt
  // covers the teacher stopping the mic while the student was still choosing.
  const toggleStudentMic = useCallback(async () => {
    const controller = controllerRef.current;
    if (!controller || micBusyRef.current || !studentAllowedRef.current) return;
    micBusyRef.current = true;
    setMicBusy(true);
    try {
      const current = controller.snapshot();
      if (current.micStatus === "on") {
        controller.setMicMuted(!current.micMuted);
      } else {
        const started = await controller.startMic();
        if (started && !studentAllowedRef.current) await controller.stopMic();
      }
    } finally {
      micBusyRef.current = false;
      setMicBusy(false);
    }
  }, []);

  const toggleHand = useCallback(
    () => sendVoice("hand", { raised: !voiceState?.me?.hand }),
    [sendVoice, voiceState?.me?.hand],
  );

  const setStudentAllowed = useCallback(
    (studentId, allowed) => sendVoice("allow", { studentId, allowed }),
    [sendVoice],
  );

  const setStudentCamera = useCallback(
    (studentId, on) => sendVoice("cameraWant", { studentId, on }),
    [sendVoice],
  );

  const turnOffAllCameras = useCallback(
    () => sendVoice("cameraWantAll", { on: false }),
    [sendVoice],
  );

  // Asking once is enough on most browsers; the track is released at once, and only the
  // answer is remembered. Anything that is not a clear yes counts as blocked.
  const requestCameraPermission = useCallback(async () => {
    if (role !== "student") return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true });
      stream.getVideoTracks().forEach((track) => track.stop());
      setCameraPermission("granted");
    } catch {
      setCameraPermission("blocked");
    }
  }, [role]);

  const dismissCameraCard = useCallback(() => setCameraCardDismissed(true), []);

  const toggleTeacherCamera = useCallback(async () => {
    const controller = controllerRef.current;
    if (!controller || cameraBusyRef.current) return;
    cameraBusyRef.current = true;
    setCameraBusy(true);
    try {
      if (controller.hasCamera()) await controller.stopCamera();
      else await controller.startCamera();
    } finally {
      cameraBusyRef.current = false;
      setCameraBusy(false);
    }
  }, []);

  // A student camera that failed waits for this tap rather than retrying in a loop.
  const retryCamera = useCallback(async () => {
    const controller = controllerRef.current;
    if (!controller || cameraBusyRef.current) return;
    cameraBusyRef.current = true;
    setCameraBusy(true);
    try {
      cameraAttemptRef.current = true;
      await controller.startCamera();
    } finally {
      cameraBusyRef.current = false;
      setCameraBusy(false);
    }
  }, []);

  // The student's own switch-off is reported with byStudent so the teacher sees why.
  const turnOffMyCamera = useCallback(async () => {
    const controller = controllerRef.current;
    if (!controller) return;
    cameraReportRef.current = "off";
    await controller.stopCamera();
  }, []);

  // The teacher's mic turns on by itself when the lesson goes live (and again after a refresh
  // during a live lesson). If the browser blocks it, the chip offers a retry button.
  useEffect(() => {
    if (role !== "teacher" || availability !== "available" || sessionStatus !== "live") return;
    if (!voiceState?.enabled || micAttemptedRef.current || mutedChoiceRef.current) return;
    void startTeacherMic();
  }, [role, availability, sessionStatus, voiceState?.enabled, startTeacherMic]);

  // A student's mic exists only while the teacher allows it and the lesson voice is on.
  const studentAllowed =
    role === "student" &&
    Boolean(voiceState?.enabled) &&
    Boolean(voiceState?.me?.allowed) &&
    sessionStatus !== "ended";

  useEffect(() => {
    studentAllowedRef.current = studentAllowed;
  }, [studentAllowed]);

  // Losing the allowance (teacher stops the mic, voice is switched off, lesson ends) releases
  // the device at once; the mic report below then tells the server this student is muted.
  useEffect(() => {
    if (role !== "student" || studentAllowed) return;
    if (controllerRef.current?.hasMic()) void controllerRef.current.stopMic();
  }, [role, studentAllowed]);

  // Switching lesson voice back on gives the automatic turn-on another chance.
  useEffect(() => {
    const enabled = Boolean(voiceState?.enabled);
    if (enabled && !previousEnabledRef.current) micAttemptedRef.current = false;
    previousEnabledRef.current = enabled;
  }, [voiceState?.enabled]);

  // Report this side's mic after every change and every successful hello, so the server's
  // muted flag is right again after a reconnect even if an earlier report was lost. The
  // server still refuses unmuted reports from a student the teacher has not allowed.
  useEffect(() => {
    if (!takesPart || availability !== "available" || helloCount === 0) return;
    sendVoice("mic", { muted: snapshot.micStatus !== "on" || snapshot.micMuted }).catch(() => {
      // Lost with the socket; the next successful hello sends it again.
    });
  }, [takesPart, availability, helloCount, snapshot.micStatus, snapshot.micMuted, sendVoice]);

  const videoEnabled = Boolean(voiceState?.videoEnabled);
  // A student's camera is on only while the teacher has asked for it.
  const studentCameraWanted =
    role === "student" &&
    videoEnabled &&
    Boolean(voiceState?.me?.cameraWanted) &&
    sessionStatus !== "ended";

  useEffect(() => {
    wantedCameraRef.current = studentCameraWanted;
  }, [studentCameraWanted]);

  useEffect(() => {
    if (!studentCameraWanted) cameraAttemptRef.current = false;
  }, [studentCameraWanted]);

  // The teacher's "camera on" makes the student browser start the camera once, with no tap.
  useEffect(() => {
    if (role !== "student" || !studentCameraWanted || cameraAttemptRef.current) return;
    const controller = controllerRef.current;
    if (!controller || controller.hasCamera()) return;
    cameraAttemptRef.current = true;
    void controller.startCamera();
  }, [role, studentCameraWanted]);

  // Losing the teacher's request (or video being switched off) releases the camera at once.
  useEffect(() => {
    if (role !== "student" || studentCameraWanted) return;
    const controller = controllerRef.current;
    if (!controller || (!controller.hasCamera() && controller.snapshot().cameraStatus === "off")) return;
    void controller.stopCamera();
  }, [role, studentCameraWanted, videoEnabled, sessionStatus]);

  // Video off, voice off, or a finished lesson releases the camera on either side.
  useEffect(() => {
    if (!takesPart || (videoEnabled && sessionStatus !== "ended")) return;
    const controller = controllerRef.current;
    if (controller?.hasCamera()) void controller.stopCamera();
  }, [takesPart, videoEnabled, sessionStatus]);

  // The student tells the server the browser's answer once, and again after every reconnect.
  useEffect(() => {
    if (role !== "student" || availability !== "available" || helloCount === 0) return;
    if (cameraPermission !== "granted" && cameraPermission !== "blocked") return;
    const sent = permissionSentRef.current;
    if (sent.state === cameraPermission && sent.hello === helloCount) return;
    permissionSentRef.current = { state: cameraPermission, hello: helloCount };
    sendVoice("cameraPermission", { state: cameraPermission }).catch(() => {
      // Lost with the socket; the next successful hello sends it again.
    });
  }, [role, availability, helloCount, cameraPermission, sendVoice]);

  // Report the camera after every change and every successful hello, like the mic. A status
  // the server does not know ("insecure" for a non-https page) is reported as a plain failure.
  useEffect(() => {
    if (!takesPart || availability !== "available" || helloCount === 0) return;
    const status = snapshot.cameraStatus;
    if (status === "starting") return;
    if (!videoEnabled && status !== "off") return;
    const byStudent = status === "off" && cameraReportRef.current === "off";
    if (byStudent) cameraReportRef.current = null;
    const mapped = status === "insecure" ? "failed" : status;
    sendVoice("camera", byStudent ? { status: mapped, byStudent: true } : { status: mapped }).catch(() => {
      // Lost with the socket; the next successful hello sends it again.
    });
  }, [takesPart, availability, helloCount, snapshot.cameraStatus, videoEnabled, sendVoice]);

  // The server also closes voice when the lesson ends; this covers a missed message.
  useEffect(() => {
    if (sessionStatus === "ended") controllerRef.current?.closeAll();
  }, [sessionStatus]);

  const unlockPlayback = useCallback(() => controllerRef.current?.unlockPlayback(), []);

  const setVoiceEnabled = useCallback((enabled) => sendVoice("enable", { enabled }), [sendVoice]);

  // The server's copy is authoritative after a reconnect; the local answer fills the gap.
  const shownCameraPermission =
    cameraPermission !== "unknown"
      ? cameraPermission
      : voiceState?.me?.cameraPermission || "unknown";
  const cameraAvailable = browserSupportsCamera();
  const cameraCardVisible =
    role === "student" &&
    takesPart &&
    cameraAvailable &&
    videoEnabled &&
    sessionStatus !== "ended" &&
    availability === "available" &&
    (shownCameraPermission === "unknown" || shownCameraPermission === "blocked") &&
    !cameraCardDismissed;

  const shownAvailability = !supported
    ? "unsupported"
    : sessionStatus === "ended"
      ? "closed"
      : availability;

  return {
    chip: voiceChip({
      role: takesPart ? role : null,
      availability: shownAvailability,
      voiceState,
      links: snapshot.links,
      micStatus: snapshot.micStatus,
      micMuted: snapshot.micMuted,
      speaking: snapshot.speaking,
      playbackBlocked: snapshot.playbackBlocked,
      signalFailed: snapshot.signalFailed,
    }),
    available: availability === "available",
    voiceEnabled: Boolean(voiceState?.enabled),
    voiceState,
    links: snapshot.links,
    speaking: snapshot.speaking,
    micStatus: snapshot.micStatus,
    micMuted: snapshot.micMuted,
    micSpeaking: Boolean(snapshot.speaking.local),
    micBusy,
    toggleMic,
    toggleStudentMic,
    toggleHand,
    setStudentAllowed,
    setStudentCamera,
    turnOffAllCameras,
    handRaised: Boolean(voiceState?.me?.hand),
    studentAllowed,
    setVoiceEnabled,
    unlockPlayback,
    retryMic: startTeacherMic,
    videoEnabled,
    cameraAvailable,
    videos: snapshot.videos,
    localVideo: snapshot.localVideo,
    cameraStatus: snapshot.cameraStatus,
    cameraBusy,
    cameraPermission: shownCameraPermission,
    cameraWanted: studentCameraWanted,
    cameraCardVisible,
    requestCameraPermission,
    dismissCameraCard,
    retryCamera,
    toggleTeacherCamera,
    turnOffMyCamera,
  };
}
