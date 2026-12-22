import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import {
  HiOutlineArrowLeft,
  HiOutlineArrowRight,
  HiOutlineArrowsPointingIn,
  HiOutlineArrowsPointingOut,
  HiOutlineEye,
  HiOutlineEyeSlash,
  HiOutlineHandRaised,
  HiOutlinePause,
  HiOutlinePlay,
  HiOutlineStop,
} from "react-icons/hi2";
import api from "../../config/api";
import { selectUser } from "../../store/slices/authSlice";
import { useSelector } from "react-redux";
import LiveLessonSlide from "../../components/liveLessons/LiveLessonSlide";
import LiveStudentAnswer from "../../components/liveLessons/LiveStudentAnswer";
import LiveStudentResult from "../../components/liveLessons/LiveStudentResult";
import LiveCapacityWarning from "../../components/liveLessons/LiveCapacityWarning";
import LiveAnswersPanel from "../../components/liveLessons/LiveAnswersPanel";
import LiveSlideStrip from "../../components/liveLessons/LiveSlideStrip";
import LiveConsoleSettings from "../../components/liveLessons/LiveConsoleSettings";
import {
  formatSeconds,
  readConsoleSettings,
  saveConsoleSettings,
  secondsLeft,
} from "../../utils/liveAnswerPanel.js";
import useLiveLessonSocket from "../../hooks/useLiveLessonSocket";
import useLiveLessonVoice from "./voice/useLiveLessonVoice";
import LiveVoiceChip from "./voice/LiveVoiceChip";
import LiveVoiceHandButton from "./voice/LiveVoiceHandButton";
import LiveVoiceMicButton from "./voice/LiveVoiceMicButton";
import LiveVoiceSwitch from "./voice/LiveVoiceSwitch";
import LiveVoiceRosterStatus from "./voice/LiveVoiceRosterStatus";
import LiveCameraButton from "./voice/LiveCameraButton";
import LiveCameraPermissionCard from "./voice/LiveCameraPermissionCard";
import LiveVideoBox from "./voice/LiveVideoBox";
import LiveVideoTile from "./voice/LiveVideoTile";
import { studentVoiceStatus } from "./voice/liveLessonVoiceChip.js";
import LetStudentIn from "./components/LetStudentIn";
import { useFeatureNamespaces } from "../../i18n/useFeatureNamespaces";
import { sourceChips } from "./liveLessonSourceChip.js";
import "./LiveLessonSessionPage.css";

const LivePresentationToolbar = ({
  title,
  subject,
  date,
  connection,
  observer,
  isFullscreen,
  timerText,
  timerExpired,
  isTeacher,
  sessionStatus,
  sessionJoined,
  sourceLabel,
  cursorSpotlightEnabled,
  voice,
  onBack,
  onToggleFullscreen,
  onToggleCursorSpotlight,
}) => (
  <header className="live-presentation-toolbar">
    <button
      className="live-presentation-back"
      type="button"
      onClick={onBack}
      aria-label="Back to live lessons"
      title="Back to live lessons"
    >
      <HiOutlineArrowLeft />
    </button>
    <div className="live-presentation-title">
      <strong title={title}>{title}</strong>
      <span>
        {[observer ? "Read-only view" : "", subject, date]
          .filter(Boolean)
          .join(" · ")}
      </span>
    </div>
    {!observer && sourceLabel && (
      <span className="live-source-chip" title={sourceLabel}>
        {sourceLabel}
      </span>
    )}
    <span className={`live-connection-pill ${connection}`}>
      {observer
        ? "Observer"
        : connection === "connected"
          ? "Connected"
          : connection}
    </span>
    {timerText && (
      <span
        className={`live-timer-pill${timerExpired ? " expired" : ""}`}
        role={timerExpired ? "status" : undefined}
        aria-label={
          timerExpired
            ? "Class timer is finished"
            : `Class timer ${timerText} remaining`
        }
      >
        {timerExpired ? "Time is up" : timerText}
      </span>
    )}
    {isTeacher && sessionStatus === "live" && (
      <button
        className={`live-cursor-toggle${cursorSpotlightEnabled ? " active" : ""}`}
        type="button"
        onClick={onToggleCursorSpotlight}
        disabled={connection !== "connected" || !sessionJoined}
        aria-pressed={cursorSpotlightEnabled}
        aria-label={`Toggle teacher cursor spotlight, currently ${cursorSpotlightEnabled ? "on" : "off"}`}
        title={`Toggle cursor spotlight (Q)`}
      >
        <span className="live-cursor-toggle-dot" aria-hidden="true" />
        {cursorSpotlightEnabled ? "Spotlight on" : "Spotlight off"}
      </button>
    )}
    {voice}
    <button
      className="live-fullscreen-toggle"
      type="button"
      onClick={onToggleFullscreen}
      aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
      title={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
    >
      {isFullscreen ? (
        <HiOutlineArrowsPointingIn />
      ) : (
        <HiOutlineArrowsPointingOut />
      )}
    </button>
  </header>
);

const LiveLessonSessionPage = () => {
  const { sessionId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const user = useSelector(selectUser);
  const role =
    user?.role === "student"
      ? "student"
      : user?.role === "teacher"
        ? "teacher"
        : "observer";
  const { t: tBuilder, i18n } = useFeatureNamespaces("liveLessonBuilder");
  const { t: tVoice } = useFeatureNamespaces("liveLessonVoice");
  const { t: tStudent } = useFeatureNamespaces("liveLessonStudent");
  const locale = i18n.language || "en";
  const [session, setSession] = useState(null);
  const socketRole = session?.isOwner ? "teacher" : role;
  const {
    state: socketState,
    roster,
    answerSummary,
    teacherOnline,
    signals,
    connection,
    error: socketError,
    sendAction,
    sendCursor,
    sendVoice,
    sendRtc,
    subscribeVoice,
    cursorSpotlight,
    sessionJoined,
  } = useLiveLessonSocket(sessionId, socketRole);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [replayAvailabilitySaving, setReplayAvailabilitySaving] =
    useState(false);
  const [replayAvailabilityError, setReplayAvailabilityError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [localAnswer, setLocalAnswer] = useState(null);
  const [endConfirm, setEndConfirm] = useState(false);
  const [observerEndConfirm, setObserverEndConfirm] = useState(false);
  const [observerEnding, setObserverEnding] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [voiceSwitchBusy, setVoiceSwitchBusy] = useState(false);
  const [voiceSwitchError, setVoiceSwitchError] = useState("");
  const [voiceRosterBusyId, setVoiceRosterBusyId] = useState(null);
  const [voiceRosterError, setVoiceRosterError] = useState("");
  const [cameraPermissionBusy, setCameraPermissionBusy] = useState(false);
  const [voiceCameraBusyId, setVoiceCameraBusyId] = useState(null);
  const [voiceCameraError, setVoiceCameraError] = useState("");
  const [timerNow, setTimerNow] = useState(Date.now());
  const [sidebarTab, setSidebarTab] = useState("live");
  const [consoleSettings, setConsoleSettings] = useState(() => readConsoleSettings());
  const [settingsBusy, setSettingsBusy] = useState(false);
  const [notesOpen, setNotesOpen] = useState(true);
  const [changingAnswer, setChangingAnswer] = useState(false);
  const [mySignal, setMySignal] = useState(null);
  const [signalBusy, setSignalBusy] = useState(false);
  const [questionNow, setQuestionNow] = useState(Date.now());
  const appliedSettingsRef = useRef("");
  const presentationRef = useRef(null);
  const slideStageRef = useRef(null);

  useEffect(() => {
    let active = true;
    api
      .get(`/live/sessions/${sessionId}`)
      .then((response) => {
        if (active) setSession(response.data?.data?.session || null);
      })
      .catch((requestError) => {
        if (active)
          setLoadError(
            requestError.response?.data?.message ||
              "Unable to open this live lesson.",
          );
      });
    return () => {
      active = false;
    };
  }, [sessionId]);

  const state = socketState || session?.state;
  const sourceLabel = state?.sourceMeta
    ? sourceChips(state.sourceMeta, tBuilder, locale).join(" · ")
    : "";
  const slide = state?.slide;
  const sessionStatus = state?.status || session?.status;
  const isTeacher = Boolean(session?.isOwner);
  const isObserver = role === "observer" && !isTeacher;
  const voiceRole = isTeacher ? "teacher" : role === "student" ? "student" : "observer";
  const lessonVoice = useLiveLessonVoice({
    role: voiceRole,
    sessionId,
    sessionStatus,
    sessionJoined,
    sendVoice,
    sendRtc,
    subscribeVoice,
  });
  const voiceChip = (
    <LiveVoiceChip
      role={voiceRole}
      chip={lessonVoice.chip}
      onTapToHear={lessonVoice.unlockPlayback}
      onRetryMic={voiceRole === "student" ? lessonVoice.toggleStudentMic : lessonVoice.retryMic}
      onToggleMic={voiceRole === "student" ? lessonVoice.toggleStudentMic : undefined}
    />
  );
  const { setVoiceEnabled: setLessonVoiceEnabled } = lessonVoice;
  const changeLessonVoice = useCallback(
    async (enabled) => {
      setVoiceSwitchError("");
      setVoiceSwitchBusy(true);
      try {
        await setLessonVoiceEnabled(enabled);
      } catch {
        setVoiceSwitchError(tVoice("voiceCard.error"));
      } finally {
        setVoiceSwitchBusy(false);
      }
    },
    [setLessonVoiceEnabled, tVoice],
  );
  const setStudentAllowed = lessonVoice.setStudentAllowed;
  const changeStudentMic = useCallback(
    async (studentId, allowed) => {
      setVoiceRosterError("");
      setVoiceRosterBusyId(studentId);
      try {
        await setStudentAllowed(studentId, allowed);
      } catch {
        setVoiceRosterError(tVoice("roster.micError"));
      } finally {
        setVoiceRosterBusyId(null);
      }
    },
    [setStudentAllowed, tVoice],
  );
  const setStudentCamera = lessonVoice.setStudentCamera;
  const changeStudentCamera = useCallback(
    async (studentId, on) => {
      setVoiceCameraError("");
      setVoiceCameraBusyId(studentId);
      try {
        await setStudentCamera(studentId, on);
      } catch {
        setVoiceCameraError(tVoice("video.roster.error"));
      } finally {
        setVoiceCameraBusyId(null);
      }
    },
    [setStudentCamera, tVoice],
  );
  const turnOffAllCameras = lessonVoice.turnOffAllCameras;
  const turnOffEveryCamera = useCallback(async () => {
    setVoiceCameraError("");
    try {
      await turnOffAllCameras();
    } catch {
      setVoiceCameraError(tVoice("video.roster.error"));
    }
  }, [turnOffAllCameras, tVoice]);
  const requestCameraPermission = lessonVoice.requestCameraPermission;
  const allowCamera = useCallback(async () => {
    setCameraPermissionBusy(true);
    try {
      await requestCameraPermission();
    } finally {
      setCameraPermissionBusy(false);
    }
  }, [requestCameraPermission]);
  const voiceTools = lessonVoice.chip ? (
    <div className="live-voice-tools">
      {voiceChip}
      {voiceRole === "student" && lessonVoice.available && lessonVoice.voiceEnabled && (
        <LiveVoiceHandButton raised={lessonVoice.handRaised} onToggle={lessonVoice.toggleHand} />
      )}
      {isTeacher && (
        <>
          <LiveVoiceMicButton
            available={lessonVoice.available}
            ready={lessonVoice.voiceEnabled}
            micStatus={lessonVoice.micStatus}
            micMuted={lessonVoice.micMuted}
            speaking={lessonVoice.micSpeaking}
            busy={lessonVoice.micBusy}
            onToggle={lessonVoice.toggleMic}
          />
          <LiveCameraButton
            available={
              lessonVoice.available &&
              lessonVoice.videoEnabled &&
              lessonVoice.cameraAvailable
            }
            on={
              lessonVoice.cameraStatus === "on" ||
              lessonVoice.cameraStatus === "paused"
            }
            busy={lessonVoice.cameraBusy}
            onToggle={lessonVoice.toggleTeacherCamera}
          />
        </>
      )}
    </div>
  ) : null;
  const canEndObservedSession = ["admin", "department_principal"].includes(
    user?.role,
  );
  const isPaused = Boolean(state?.paused ?? session?.paused);
  const currentIndex =
    state?.currentSlideIndex ?? session?.currentSlideIndex ?? 0;
  const totalSlides = state?.totalSlides ?? session?.totalSlides ?? 0;
  // The answer just sent wins over the one in the last state message, which may be older
  // when a student changed their answer.
  const submittedAnswer = localAnswer || state?.myAnswer;
  const allowAnswerChange = state?.allowAnswerChange !== false;
  const questionEndsAt = state?.questionOpen ? state?.questionEndsAt : null;
  const questionSeconds = secondsLeft(questionEndsAt, questionNow);
  const currentRoster = roster.length
    ? roster
    : state?.roster || session?.roster || [];
  const voiceStudents = new Map(
    (lessonVoice.voiceState?.students || []).map((entry) => [entry.studentId, entry]),
  );
  const showVoiceStatus = lessonVoice.available && lessonVoice.voiceEnabled;
  const showVideoStatus = lessonVoice.available && lessonVoice.videoEnabled;

  const videoRoom = lessonVoice.available && lessonVoice.videoEnabled;
  const teacherPeerId = lessonVoice.voiceState?.teacher?.peerId;
  const teacherCameraStatus = lessonVoice.voiceState?.teacher?.camera || "off";
  const teacherVideoStream = teacherPeerId
    ? lessonVoice.videos[teacherPeerId]
    : null;
  const teacherCameraLive =
    teacherCameraStatus === "on" || teacherCameraStatus === "paused";
  const ownCameraLive =
    lessonVoice.cameraStatus === "on" || lessonVoice.cameraStatus === "paused";
  const videoFullscreen =
    isFullscreen || (!isTeacher && Boolean(state?.studentsFullscreen));

  const teacherVideoTiles =
    videoRoom && isTeacher
      ? (lessonVoice.voiceState?.students || [])
          .filter(
            (entry) => entry.cameraWanted || (entry.camera && entry.camera !== "off"),
          )
          .map((entry) => {
            const rosterEntry = currentRoster.find(
              (student) => student.studentId === entry.studentId,
            );
            const name =
              rosterEntry?.name || tVoice("video.tile.studentFallback");
            const live = entry.camera === "on" || entry.camera === "paused";
            return {
              key: entry.studentId,
              node: (
                <LiveVideoTile
                  stream={live ? lessonVoice.videos[entry.peerId] : null}
                  label={name}
                  status={
                    entry.cameraWanted && entry.camera === "off"
                      ? "connecting"
                      : entry.camera || "off"
                  }
                  action={{
                    pressed: Boolean(entry.cameraWanted),
                    label: tVoice(
                      entry.cameraWanted
                        ? "video.roster.turnOff"
                        : "video.roster.turnOn",
                    ),
                    text: tVoice(
                      entry.cameraWanted
                        ? "video.roster.stopShort"
                        : "video.roster.startShort",
                    ),
                    busy: voiceCameraBusyId === entry.studentId,
                    onClick: () =>
                      changeStudentCamera(entry.studentId, !entry.cameraWanted),
                  }}
                />
              ),
            };
          })
      : [];

  const studentVideoTiles =
    videoRoom && voiceRole === "student"
      ? [
          teacherCameraLive
            ? {
                key: "teacher",
                node: (
                  <LiveVideoTile
                    stream={teacherVideoStream}
                    label={tVoice("video.tile.teacher")}
                    status={teacherVideoStream ? teacherCameraStatus : "connecting"}
                  />
                ),
              }
            : null,
          ownCameraLive
            ? {
                key: "self",
                node: (
                  <LiveVideoTile
                    stream={lessonVoice.localVideo}
                    label={tVoice("video.tile.you")}
                    status={lessonVoice.cameraStatus}
                  />
                ),
              }
            : null,
        ].filter(Boolean)
      : [];

  const studentVideoFooter = ownCameraLive ? (
    <div className="live-video-self-note">
      <span>{tVoice("video.self.on")}</span>
      <LiveCameraButton
        available
        on
        busy={lessonVoice.cameraBusy}
        onToggle={lessonVoice.turnOffMyCamera}
        labelled
      />
    </div>
  ) : null;
  const teacherVideoFooter = teacherVideoTiles.length ? (
    <button type="button" onClick={turnOffEveryCamera}>
      {tVoice("video.box.turnOffAll")}
    </button>
  ) : null;

  // A camera the teacher wants but the browser refused: tell the student why and offer a retry.
  const studentCameraProblem = Boolean(
    voiceRole === "student" &&
      videoRoom &&
      lessonVoice.cameraWanted &&
      !ownCameraLive &&
      ["blocked", "not_found", "in_use", "unsupported", "failed", "insecure"].includes(
        lessonVoice.cameraStatus,
      ),
  );
  const studentCameraProblemText = tVoice(
    `video.tile.${lessonVoice.cameraStatus === "insecure" ? "failed" : lessonVoice.cameraStatus}`,
  );

  const revealed = Boolean(state?.revealed);
  const timerDurationMinutes = Number(
    state?.timerDurationMinutes ?? session?.timerDurationMinutes ?? 0,
  );
  const timerStartedAt = state?.startedAt || session?.startedAt;
  const timerPausedAt = state?.pausedAt || session?.pausedAt;
  const totalPausedMs = Number(
    state?.totalPausedMs ?? session?.totalPausedMs ?? 0,
  );
  const timerElapsedAt =
    isPaused && timerPausedAt ? new Date(timerPausedAt).getTime() : timerNow;
  const timerElapsedMs = timerStartedAt
    ? Math.max(
        0,
        timerElapsedAt - new Date(timerStartedAt).getTime() - totalPausedMs,
      )
    : 0;
  const timerSecondsRemaining =
    timerStartedAt && timerDurationMinutes > 0
      ? Math.max(
          0,
          Math.ceil((timerDurationMinutes * 60_000 - timerElapsedMs) / 1000),
        )
      : null;
  const timerExpired = timerSecondsRemaining === 0;
  const timerText =
    timerSecondsRemaining === null
      ? ""
      : `${String(Math.floor(timerSecondsRemaining / 60)).padStart(2, "0")}:${String(timerSecondsRemaining % 60).padStart(2, "0")}`;
  const sessionDate =
    session?.startedAt || session?.scheduledAt || session?.createdAt;
  const formattedSessionDate = sessionDate
    ? new Intl.DateTimeFormat(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
        timeZoneName: "short",
        timeZone: session.timeZone || undefined,
      }).format(new Date(sessionDate))
    : "";

  const toggleCursorSpotlight = useCallback(() => {
    const enabled = !cursorSpotlight.enabled;
    const canToggle =
      !isTeacher ||
      sessionStatus !== "live" ||
      connection !== "connected" ||
      !sessionJoined;
    if (canToggle) return;
    sendCursor("toggle", { enabled });
  }, [
    connection,
    cursorSpotlight.enabled,
    isTeacher,
    sendCursor,
    sessionJoined,
    sessionStatus,
  ]);

  const sendCursorPosition = useCallback(
    (x, y) => {
      if (
        !isTeacher ||
        !cursorSpotlight.enabled ||
        sessionStatus !== "live" ||
        state?.slideHidden
      ) {
        return;
      }
      sendCursor("move", {
        x: Math.max(0, Math.min(1, x)),
        y: Math.max(0, Math.min(1, y)),
      });
    },
    [
      cursorSpotlight.enabled,
      isTeacher,
      sendCursor,
      sessionStatus,
      state?.slideHidden,
    ],
  );

  const handleSlidePointerMove = useCallback(
    (event) => {
      if (!isTeacher || event.target instanceof HTMLIFrameElement) return;
      const slideElement = event.currentTarget.querySelector(".live-slide");
      if (!slideElement) return;
      const bounds = slideElement.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return;
      sendCursorPosition(
        (event.clientX - bounds.left) / bounds.width,
        (event.clientY - bounds.top) / bounds.height,
      );
    },
    [isTeacher, sendCursorPosition],
  );

  const handleSlidePointerLeave = useCallback(() => {
    if (isTeacher && cursorSpotlight.enabled) sendCursor("hide");
  }, [cursorSpotlight.enabled, isTeacher, sendCursor]);

  useEffect(() => {
    if (!isTeacher || !cursorSpotlight.enabled) return undefined;
    const handleIframePointer = (event) => {
      const stage = slideStageRef.current;
      const slideElement = stage?.querySelector(".live-slide");
      const iframe = stage?.querySelector("iframe");
      if (
        !stage ||
        !slideElement ||
        !iframe?.contentWindow ||
        event.source !== iframe.contentWindow
      )
        return;
      if (event.data?.type === "live-lesson-slide-pointer-leave") {
        handleSlidePointerLeave();
        return;
      }
      if (
        event.data?.type !== "live-lesson-slide-pointer" ||
        !Number.isFinite(event.data.x) ||
        !Number.isFinite(event.data.y) ||
        event.data.x < 0 ||
        event.data.x > 1 ||
        event.data.y < 0 ||
        event.data.y > 1
      ) {
        return;
      }
      const slideBounds = slideElement.getBoundingClientRect();
      const iframeBounds = iframe.getBoundingClientRect();
      if (!slideBounds.width || !slideBounds.height) return;
      sendCursorPosition(
        (iframeBounds.left -
          slideBounds.left +
          event.data.x * iframeBounds.width) /
          slideBounds.width,
        (iframeBounds.top -
          slideBounds.top +
          event.data.y * iframeBounds.height) /
          slideBounds.height,
      );
    };
    window.addEventListener("message", handleIframePointer);
    return () => window.removeEventListener("message", handleIframePointer);
  }, [
    cursorSpotlight.enabled,
    handleSlidePointerLeave,
    isTeacher,
    sendCursorPosition,
  ]);

  useEffect(() => {
    if (!isTeacher || sessionStatus !== "live") return undefined;
    const onKeyDown = (event) => {
      if (
        event.key.toLowerCase() !== "q" ||
        event.repeat ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        event.target?.isContentEditable ||
        ["INPUT", "TEXTAREA", "SELECT"].includes(event.target?.tagName)
      ) {
        return;
      }
      event.preventDefault();
      toggleCursorSpotlight();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isTeacher, sessionStatus, toggleCursorSpotlight]);

  useEffect(() => {
    setLocalAnswer(null);
    setChangingAnswer(false);
    // The server clears every signal when the slide changes, so the buttons start fresh too.
    setMySignal(null);
  }, [slide?._id]);

  useEffect(() => {
    if (!questionEndsAt) return undefined;
    setQuestionNow(Date.now());
    const timer = window.setInterval(() => setQuestionNow(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [questionEndsAt]);

  useEffect(() => {
    if (
      sessionStatus !== "live" ||
      isPaused ||
      !timerStartedAt ||
      timerDurationMinutes <= 0
    )
      return undefined;
    const timerEndAt =
      new Date(timerStartedAt).getTime() +
      timerDurationMinutes * 60_000 +
      totalPausedMs;
    setTimerNow(Date.now());
    const timer = window.setInterval(() => {
      const now = Date.now();
      setTimerNow(now);
      if (now >= timerEndAt) window.clearInterval(timer);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [
    isPaused,
    sessionStatus,
    timerStartedAt,
    timerDurationMinutes,
    totalPausedMs,
  ]);

  useEffect(() => {
    const syncFullscreen = () => {
      setIsFullscreen(document.fullscreenElement === presentationRef.current);
    };
    document.addEventListener("fullscreenchange", syncFullscreen);
    return () =>
      document.removeEventListener("fullscreenchange", syncFullscreen);
  }, []);

  const toggleFullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement === presentationRef.current) {
        await document.exitFullscreen();
      } else {
        await presentationRef.current?.requestFullscreen();
      }
    } catch (fullscreenError) {
      setActionError(
        fullscreenError.message || "Could not change fullscreen mode.",
      );
    }
  }, []);

  const act = useCallback(
    async (action, data) => {
      setActionError("");
      try {
        await sendAction(action, data);
      } catch (actionFailure) {
        setActionError(actionFailure.message);
      }
    },
    [sendAction],
  );

  // The teacher's saved choice on answer changes applies to every lesson they run, so a new
  // session is brought in line with it once the connection is up.
  useEffect(() => {
    if (!isTeacher || connection !== "connected" || !state || sessionStatus === "ended") return;
    if (appliedSettingsRef.current === String(sessionId)) return;
    appliedSettingsRef.current = String(sessionId);
    if ((state.allowAnswerChange !== false) !== consoleSettings.allowAnswerChange) {
      void act("settings:update", { allowAnswerChange: consoleSettings.allowAnswerChange });
    }
  }, [act, connection, consoleSettings.allowAnswerChange, isTeacher, sessionId, sessionStatus, state]);

  const changeConsoleSettings = async (patch) => {
    const next = { ...consoleSettings, ...patch };
    setConsoleSettings(next);
    saveConsoleSettings(next);
    if (typeof patch.allowAnswerChange === "boolean" && sessionStatus !== "ended") {
      setSettingsBusy(true);
      try {
        await act("settings:update", { allowAnswerChange: patch.allowAnswerChange });
      } finally {
        setSettingsBusy(false);
      }
    }
  };

  // Observers hold no socket control, so an admin closing a lesson its teacher abandoned
  // goes through the REST endpoint that performs the same end and broadcasts the new state.
  const endObservedSession = async () => {
    if (observerEnding) return;
    setObserverEnding(true);
    setActionError("");
    try {
      const response = await api.post(`/live/sessions/${sessionId}/end`);
      const endedSession = response.data?.data?.session;
      setSession((previous) =>
        previous
          ? { ...previous, status: endedSession?.status || "ended" }
          : previous,
      );
      setObserverEndConfirm(false);
    } catch (endFailure) {
      setActionError(
        endFailure.response?.data?.message || "Could not end this lesson.",
      );
    } finally {
      setObserverEnding(false);
    }
  };

  const updateReplayAvailability = async (available) => {
    setReplayAvailabilitySaving(true);
    setReplayAvailabilityError("");
    try {
      const response = await api.patch(
        `/live/sessions/${sessionId}/replay-availability`,
        { available },
      );
      setSession((current) =>
        current
          ? {
              ...current,
              replayAvailable: response.data?.data?.replayAvailable === true,
            }
          : current,
      );
    } catch (requestError) {
      setReplayAvailabilityError(
        requestError.response?.data?.message ||
          "Could not update replay availability.",
      );
    } finally {
      setReplayAvailabilitySaving(false);
    }
  };

  useEffect(() => {
    if ((!isTeacher && role !== "teacher") || sessionStatus !== "live")
      return undefined;

    const onKeyDown = (event) => {
      if (
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.target?.isContentEditable
      )
        return;
      if (["INPUT", "TEXTAREA", "SELECT"].includes(event.target?.tagName))
        return;

      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        const nextIndex = currentIndex + (event.key === "ArrowRight" ? 1 : -1);
        if (
          connection !== "connected" ||
          isPaused ||
          nextIndex < 0 ||
          nextIndex >= totalSlides
        )
          return;
        event.preventDefault();
        void act("slide:change", { index: nextIndex });
        return;
      }

      const key = event.key.toLowerCase();
      if (key === "f" && event.shiftKey) {
        if (connection !== "connected" || isPaused) return;
        event.preventDefault();
        void act("students:fullscreen", {
          enabled: !state?.studentsFullscreen,
        });
        return;
      }
      if (event.shiftKey || connection !== "connected") return;
      if (isPaused && key !== "f") return;
      if (key === "f") {
        event.preventDefault();
        void toggleFullscreen();
      } else if (key === "h") {
        event.preventDefault();
        void act("slide:hide", { hidden: !state?.slideHidden });
      } else if (key === "r" && slide?.question && !revealed) {
        event.preventDefault();
        void act("results:reveal");
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    act,
    connection,
    currentIndex,
    isTeacher,
    revealed,
    role,
    sessionStatus,
    slide?.question,
    isPaused,
    state?.questionOpen,
    state?.slideHidden,
    state?.studentsFullscreen,
    toggleFullscreen,
    totalSlides,
  ]);

  const toggleSignal = async (kind) => {
    const next = mySignal === kind ? null : kind;
    setSignalBusy(true);
    try {
      await sendAction("signal:set", { kind: next });
      setMySignal(next);
    } catch (requestError) {
      setActionError(requestError.message);
    } finally {
      setSignalBusy(false);
    }
  };

  const submitAnswer = async (payload) => {
    if (submitting || (submittedAnswer && !changingAnswer) || !slide?._id || isPaused) return;
    setSubmitting(true);
    setActionError("");
    try {
      await sendAction("answer:submit", { slideId: String(slide._id), ...payload });
      setLocalAnswer(payload);
      setChangingAnswer(false);
    } catch (requestError) {
      setActionError(requestError.message);
    } finally {
      setSubmitting(false);
    }
  };

  if (loadError)
    return (
      <div className="live-session-page">
        <div className="live-error-banner">
          {loadError}
          <button onClick={() => navigate("/portal/live-lessons")}>
            Back to lessons
          </button>
        </div>
      </div>
    );
  if (!session)
    return (
      <div className="live-session-page">
        <div className="live-loading">Opening lesson session…</div>
      </div>
    );

  return (
    <main
      className={`live-session-page ${isTeacher ? "teacher-view" : isObserver ? "observer-view" : "student-view"} ${!isTeacher && state?.studentsFullscreen ? "student-presentation-fullscreen" : ""}`}
    >
      {sessionStatus === "waiting" && (
        <header className="live-session-topbar">
          <button
            className="live-session-back"
            onClick={() => navigate("/portal/live-lessons")}
            aria-label="Back to live lessons"
          >
            <HiOutlineArrowLeft />
          </button>
          <div className="live-session-heading">
            <span className="live-eyebrow">
              {isTeacher ? "TEACHER CONSOLE" : "LIVE CLASSROOM"}
            </span>
            <h1>{session.lessonTitle}</h1>
            {(session.lessonSubject ||
              session.lessonGrade ||
              formattedSessionDate) && (
              <span className="live-session-meta">
                {[
                  session.lessonSubject,
                  session.lessonGrade,
                  formattedSessionDate,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            )}
          </div>
          <span className={`live-connection-pill ${connection}`}>
            {connection === "connected" ? "Connected" : connection}
          </span>
        </header>
      )}

      {(socketError || actionError) && (
        <div className="live-error-banner" role="alert">
          {actionError || socketError}
          <button onClick={() => setActionError("")}>Dismiss</button>
        </div>
      )}
      {location.state?.invitationNotice && (
        <div className="live-invitation-notice" role="status">
          {location.state.invitationNotice}
        </div>
      )}
      <div className="live-session-layout">
        {role === "student" &&
          session.meetingUrl &&
          sessionStatus !== "ended" && (
            <aside className="live-meeting-banner">
              <div>
                <strong>Your class has an online meeting</strong>
                <span>
                  Keep the Live Lesson open while you join the meeting.
                </span>
              </div>
              <a
                className="live-session-primary"
                href={session.meetingUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                Join meeting
              </a>
            </aside>
          )}
        <section className="live-session-main">
          {isTeacher && sessionStatus === "waiting" && (
            <div className="live-waiting-banner">
              <div>
                <strong>Ready when you are</strong>
                <span>
                  Share this code with your students so they can join.
                </span>
              </div>
              <code>{session.joinCode}</code>
            </div>
          )}
          {isTeacher && sessionStatus === "waiting" && (
            <div className="live-teacher-prestart">
              <div className="live-presentation" ref={presentationRef}>
                <LivePresentationToolbar
                  title={session.lessonTitle}
                  subject={session.lessonSubject}
                  date={formattedSessionDate}
                  connection={connection}
                  observer={isObserver}
                  isTeacher={isTeacher}
                  sessionStatus={sessionStatus}
                  sessionJoined={sessionJoined}
                  sourceLabel={sourceLabel}
                  cursorSpotlightEnabled={cursorSpotlight.enabled}
                  voice={voiceTools}
                  isFullscreen={isFullscreen}
                  timerText={sessionStatus === "live" ? timerText : ""}
                  timerExpired={timerExpired && isTeacher}
                  onBack={() => navigate("/portal/live-lessons")}
                  onToggleFullscreen={toggleFullscreen}
                  onToggleCursorSpotlight={toggleCursorSpotlight}
                />
                <div className="live-slide-stage">
                  <LiveLessonSlide
                    slide={slide || session.state?.slide}
                    index={currentIndex}
                    total={totalSlides}
                    language={session.lessonLanguage}
                    allowScripts
                    hideHtmlHeader={
                      (slide || session.state?.slide)?.type === "html"
                    }
                  />
                </div>
              </div>
              <LiveCapacityWarning sessionId={sessionId} />
              <button
                className="live-session-primary"
                disabled={connection !== "connected"}
                onClick={() => act("session:start")}
              >
                <HiOutlinePlay /> Start lesson for students
              </button>
            </div>
          )}
          {sessionStatus !== "waiting" && (
            <div className="live-presentation" ref={presentationRef}>
              <LivePresentationToolbar
                title={session.lessonTitle}
                subject={session.lessonSubject}
                date={formattedSessionDate}
                connection={connection}
                observer={isObserver}
                isTeacher={isTeacher}
                sessionStatus={sessionStatus}
                sessionJoined={sessionJoined}
                sourceLabel={sourceLabel}
                cursorSpotlightEnabled={cursorSpotlight.enabled}
                voice={voiceTools}
                isFullscreen={isFullscreen}
                timerText={sessionStatus === "live" ? timerText : ""}
                timerExpired={timerExpired && isTeacher}
                onBack={() => navigate("/portal/live-lessons")}
                onToggleFullscreen={toggleFullscreen}
                onToggleCursorSpotlight={toggleCursorSpotlight}
              />
              <div
                className="live-slide-stage"
                ref={slideStageRef}
                onPointerMove={handleSlidePointerMove}
                onPointerLeave={handleSlidePointerLeave}
              >
                <LiveLessonSlide
                  slide={slide}
                  index={currentIndex}
                  total={totalSlides}
                  language={session.lessonLanguage}
                  allowScripts
                  hideHtmlHeader={slide?.type === "html"}
                  hidden={!isTeacher && state?.slideHidden}
                >
                  {slide?.question && (
                    <section className="live-question-card">
                      <div className="live-question-topline">
                        <span>
                          {isTeacher
                            ? "LIVE QUESTION"
                            : isObserver
                              ? "LIVE QUESTION · OBSERVING"
                              : slide.question.kind === "tf"
                                ? tStudent("status.trueFalse")
                                : tStudent("status.yourAnswer")}
                        </span>
                        <span>
                          {state?.questionOpen
                            ? questionSeconds !== null
                              ? tStudent("status.openTimer", { time: formatSeconds(questionSeconds) })
                              : tStudent("status.open")
                            : revealed
                              ? tStudent("status.revealed")
                              : tStudent("status.waiting")}
                        </span>
                      </div>
                      <h2>
                        {slide.question.kind === "fill_in_blank"
                          ? String(slide.question.prompt || "").replace(
                              /\{\{\s*(?:blank:)?\s*[A-Za-z0-9_-]+\s*\}\}/g,
                              "____",
                            )
                          : slide.question.prompt}
                      </h2>
                      <LiveStudentAnswer
                        key={String(slide._id)}
                        question={slide.question}
                        answer={changingAnswer ? null : submittedAnswer}
                        canAnswer={
                          role === "student" &&
                          !isTeacher &&
                          !isPaused &&
                          Boolean(state?.questionOpen) &&
                          (!submittedAnswer || changingAnswer)
                        }
                        submitting={submitting}
                        onSubmit={submitAnswer}
                        review={role === "student" ? state?.myReview : null}
                        revealed={revealed && role === "student"}
                      />
                      {submittedAnswer && !changingAnswer && !revealed && role === "student" && (
                        <div className="live-answer-locked">
                          {allowAnswerChange && state?.questionOpen
                            ? tStudent("answer.sentCanChange")
                            : tStudent("answer.sentLocked")}
                        </div>
                      )}
                      {submittedAnswer &&
                        !changingAnswer &&
                        !revealed &&
                        role === "student" &&
                        allowAnswerChange &&
                        state?.questionOpen &&
                        !isPaused && (
                          <button
                            type="button"
                            className="live-session-secondary live-change-answer"
                            onClick={() => setChangingAnswer(true)}
                          >
                            {tStudent("answer.change")}
                          </button>
                        )}
                      {revealed && role === "student" && (
                        <LiveStudentResult
                          answered={Boolean(state?.myAnswer)}
                          isCorrect={state?.myIsCorrect}
                          marks={state?.myMarks}
                          explanation={state?.myExplanation}
                        />
                      )}
                      {role === "student" && sessionStatus === "live" && !revealed && (
                        <div className="live-signals" role="group" aria-label={tStudent("signals.title")}>
                          <span>{tStudent("signals.title")}</span>
                          {[
                            ["stuck", tStudent("signals.stuck")],
                            ["too_fast", tStudent("signals.tooFast")],
                          ].map(([kind, label]) => (
                            <button
                              key={kind}
                              type="button"
                              className="live-signal"
                              aria-pressed={mySignal === kind}
                              disabled={signalBusy || connection !== "connected"}
                              title={tStudent("signals.help")}
                              onClick={() => toggleSignal(kind)}
                            >
                              {label}
                            </button>
                          ))}
                        </div>
                      )}
                    </section>
                  )}
                  {(isTeacher || role === "student") &&
                    cursorSpotlight.enabled &&
                    cursorSpotlight.visible &&
                    !state?.slideHidden && (
                      <span
                        className="live-cursor-spotlight"
                        aria-hidden="true"
                        style={{
                          left: `${cursorSpotlight.x * 100}%`,
                          top: `${cursorSpotlight.y * 100}%`,
                        }}
                      />
                    )}
                </LiveLessonSlide>
              </div>
              {role === "student" && sessionStatus === "live" && !teacherOnline && (
                <div className="live-paused-banner" role="status">
                  <strong>{tStudent("banner.teacherAway")}</strong>
                  <span>{tStudent("banner.teacherAwayHelp")}</span>
                </div>
              )}
              {!isTeacher && isPaused && (
                <div className="live-paused-banner" role="status">
                  <strong>{tStudent("banner.paused")}</strong>
                  <span>{tStudent("banner.pausedHelp")}</span>
                </div>
              )}
              {((isTeacher && teacherVideoTiles.length > 0) ||
                (voiceRole === "student" && studentVideoTiles.length > 0)) && (
                <LiveVideoBox
                  role={isTeacher ? "teacher" : "student"}
                  tiles={isTeacher ? teacherVideoTiles : studentVideoTiles}
                  footer={isTeacher ? teacherVideoFooter : studentVideoFooter}
                  fullscreen={videoFullscreen}
                />
              )}
              {lessonVoice.cameraCardVisible && (
                <LiveCameraPermissionCard
                  state={lessonVoice.cameraPermission}
                  busy={cameraPermissionBusy}
                  onAllow={allowCamera}
                  onDismiss={lessonVoice.dismissCameraCard}
                />
              )}
              {studentCameraProblem && !lessonVoice.cameraCardVisible && (
                <div className="live-camera-card" role="alert">
                  <p className="live-camera-card-title">{studentCameraProblemText}</p>
                  <div className="live-camera-card-actions">
                    <button
                      className="live-camera-card-allow"
                      type="button"
                      disabled={lessonVoice.cameraBusy}
                      onClick={lessonVoice.retryCamera}
                    >
                      {tVoice("video.permission.retry")}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
          {isTeacher && isPaused && (
            <div className="live-paused-banner" role="status">
              <strong>Lesson paused</strong>
              <span>
                Students cannot answer or navigate slides until you resume.
              </span>
            </div>
          )}
          {sessionStatus === "ended" && (
            <div className="live-ended-banner">
              {isTeacher
                ? "This live lesson has ended. Review the session report or replay the lesson."
                : role === "student"
                  ? "This live lesson has ended. Your teacher can now review the session."
                  : "This live lesson has ended."}
            </div>
          )}
          {isTeacher && sessionStatus === "live" && (
            <LiveSlideStrip
              outline={state?.slideOutline || []}
              currentIndex={currentIndex}
              disabled={connection !== "connected" || isPaused}
              onJump={(index) => act("slide:change", { index })}
            />
          )}
          {isTeacher &&
            sessionStatus !== "ended" &&
            sessionStatus !== "waiting" && (
              <div className="live-teacher-controls">
                <div className="live-slide-controls">
                  <button
                    className="live-session-secondary"
                    disabled={
                      connection !== "connected" ||
                      isPaused ||
                      currentIndex <= 0
                    }
                    onClick={() =>
                      act("slide:change", { index: currentIndex - 1 })
                    }
                  >
                    <HiOutlineArrowLeft /> Previous
                  </button>
                  <span>
                    Slide {Math.min(currentIndex + 1, totalSlides)} of{" "}
                    {totalSlides}
                  </span>
                  <button
                    className="live-session-secondary"
                    disabled={
                      connection !== "connected" ||
                      isPaused ||
                      currentIndex >= totalSlides - 1
                    }
                    onClick={() =>
                      act("slide:change", { index: currentIndex + 1 })
                    }
                  >
                    Next <HiOutlineArrowRight />
                  </button>
                  <span
                    className="live-keyboard-hint"
                    aria-label="Keyboard shortcuts"
                  >
                    ← → slides · R release · H hide · F fullscreen
                  </span>
                </div>
                {slide?.question && (
                  <div className="live-question-controls">
                    <button
                      className="live-session-secondary"
                      title="Release answers (R)"
                      onClick={() => act("results:reveal")}
                      disabled={
                        connection !== "connected" || isPaused || revealed
                      }
                    >
                      Release answers <kbd>R</kbd>
                    </button>
                    <label className="live-question-timer">
                      <select
                        aria-label="Question timer"
                        value=""
                        disabled={connection !== "connected" || isPaused || revealed || !state?.questionOpen}
                        onChange={(event) => {
                          const seconds = Number(event.target.value);
                          if (Number.isFinite(seconds)) void act("question:timer", { seconds });
                        }}
                      >
                        <option value="" disabled>
                          {questionSeconds !== null ? "Change timer" : "Question timer"}
                        </option>
                        <option value="30">30 seconds</option>
                        <option value="60">1 minute</option>
                        <option value="90">1 minute 30</option>
                        <option value="120">2 minutes</option>
                        <option value="180">3 minutes</option>
                        {questionSeconds !== null && <option value="0">Stop the timer</option>}
                      </select>
                      {questionSeconds !== null && (
                        <span className="live-question-countdown" role="timer" aria-live="off">
                          {formatSeconds(questionSeconds)}
                        </span>
                      )}
                    </label>
                  </div>
                )}
                <div className="live-session-end">
                  {!endConfirm && (
                    <button
                      className="live-session-secondary"
                      disabled={connection !== "connected"}
                      onClick={() =>
                        act(isPaused ? "session:resume" : "session:pause")
                      }
                    >
                      {isPaused ? (
                        <>
                          <HiOutlinePlay /> Resume lesson
                        </>
                      ) : (
                        <>
                          <HiOutlinePause /> Pause lesson
                        </>
                      )}
                    </button>
                  )}
                  {!endConfirm ? (
                    <button
                      className="live-session-danger"
                      onClick={() => setEndConfirm(true)}
                    >
                      <HiOutlineStop /> End session
                    </button>
                  ) : (
                    <div className="live-end-confirm">
                      <span>End the session for everyone?</span>
                      <button
                        onClick={() => {
                          setEndConfirm(false);
                          act("session:end");
                        }}
                      >
                        End lesson
                      </button>
                      <button onClick={() => setEndConfirm(false)}>
                        Keep teaching
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}
        </section>

        {isTeacher || isObserver ? (
          <aside className="live-teacher-sidebar">
            {isTeacher && sessionStatus !== "ended" && (
              <div className="live-sidebar-tabs" role="tablist" aria-label="Teacher panel">
                <button
                  type="button"
                  role="tab"
                  aria-selected={sidebarTab === "live"}
                  onClick={() => setSidebarTab("live")}
                >
                  Live
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={sidebarTab === "settings"}
                  onClick={() => setSidebarTab("settings")}
                >
                  Settings
                </button>
              </div>
            )}
            {isTeacher && sessionStatus !== "ended" && sidebarTab === "settings" ? (
              <LiveConsoleSettings
                settings={consoleSettings}
                busy={settingsBusy || connection !== "connected"}
                onChange={changeConsoleSettings}
              />
            ) : (
            <>
            {isTeacher && sessionStatus === "live" && (
              <LiveAnswersPanel
                summary={answerSummary}
                roster={currentRoster}
                showNames={consoleSettings.showNames}
                questionOpen={Boolean(state?.questionOpen)}
                revealed={revealed}
                hasQuestion={Boolean(slide?.question)}
                signals={signals}
              />
            )}
            {isTeacher && sessionStatus !== "ended" && (
              <section className="live-control-card live-notes-card" aria-label="Speaker notes">
                <div className="live-answers-head">
                  <h2>Speaker notes</h2>
                  <button
                    type="button"
                    className="live-answers-toggle"
                    aria-expanded={notesOpen}
                    onClick={() => setNotesOpen((open) => !open)}
                  >
                    {notesOpen ? "Hide" : "Show"}
                  </button>
                </div>
                {notesOpen && (
                  <>
                    <p className="live-notes-text" dir="auto">
                      {state?.speakerNotes || "No notes on this slide."}
                    </p>
                    <small>Only you see these. Students never receive them.</small>
                  </>
                )}
              </section>
            )}
            {isObserver && canEndObservedSession && sessionStatus === "live" && (
              <div className="live-control-card">
                <h2>Lesson control</h2>
                <p>
                  This lesson is still running. Ending it closes the lesson
                  for every student and unlocks the session report.
                </p>
                {observerEndConfirm ? (
                  <div className="live-end-confirm">
                    <span>End the session for everyone?</span>
                    <button
                      onClick={endObservedSession}
                      disabled={observerEnding}
                    >
                      {observerEnding ? "Ending…" : "End lesson"}
                    </button>
                    <button
                      onClick={() => setObserverEndConfirm(false)}
                      disabled={observerEnding}
                    >
                      Keep it running
                    </button>
                  </div>
                ) : (
                  <button
                    className="live-session-danger full-width"
                    onClick={() => setObserverEndConfirm(true)}
                  >
                    <HiOutlineStop /> End session
                  </button>
                )}
              </div>
            )}
            {isTeacher && sessionStatus !== "waiting" && (
              <div className="live-control-card">
                <h2>Student view</h2>
                <p>
                  Hide lesson content or expand the presentation across
                  students’ app windows. Shift+F does not enter browser
                  fullscreen; each student can use the fullscreen button on
                  their slide. Use Shift+F again to restore their normal view.
                </p>
                <button
                  className="live-session-secondary full-width"
                  title="Toggle student slide visibility (H)"
                  disabled={connection !== "connected" || isPaused}
                  onClick={() =>
                    act("slide:hide", { hidden: !state?.slideHidden })
                  }
                >
                  {state?.slideHidden ? (
                    <>
                      <HiOutlineEye /> Show slide
                    </>
                  ) : (
                    <>
                      <HiOutlineEyeSlash /> Hide slide
                    </>
                  )}
                  <kbd>H</kbd>
                </button>
                <button
                  className="live-session-secondary full-width"
                  disabled={connection !== "connected" || isPaused}
                  onClick={() =>
                    act("students:fullscreen", {
                      enabled: !state?.studentsFullscreen,
                    })
                  }
                >
                  {state?.studentsFullscreen ? (
                    <>
                      <HiOutlineArrowsPointingIn /> Restore student view
                    </>
                  ) : (
                    <>
                      <HiOutlineArrowsPointingOut /> Expand student view
                    </>
                  )}
                  <kbd>Shift+F</kbd>
                </button>
              </div>
            )}
            {isTeacher && sessionStatus !== "ended" && lessonVoice.available && (
              <LiveVoiceSwitch
                enabled={lessonVoice.voiceEnabled}
                busy={voiceSwitchBusy}
                error={voiceSwitchError}
                onChange={changeLessonVoice}
              />
            )}
            <div className="live-control-card">
              <div className="live-roster-heading">
                <div>
                  <h2>Class roster</h2>
                  <p>{currentRoster.length} students</p>
                </div>
                <span className="live-roster-count">
                  {
                    currentRoster.filter(
                      (student) => student.presence === "in_lesson",
                    ).length
                  }{" "}
                  here
                </span>
              </div>
              <div className="live-roster-list">
                {currentRoster.map((student) => {
                  const voiceStudent = voiceStudents.get(student.studentId);
                  return (
                    <div className="live-roster-student" key={student.studentId}>
                      <span className={`live-presence-dot ${student.presence}`} />
                      <span>{student.name}</span>
                      {showVoiceStatus && voiceStudent?.hand && (
                        <span
                          className="live-roster-hand"
                          aria-label={tVoice("roster.handRaised")}
                          title={tVoice("roster.handRaised")}
                        >
                          <HiOutlineHandRaised aria-hidden="true" />
                        </span>
                      )}
                      {showVoiceStatus && (
                        <LiveVoiceRosterStatus
                          status={studentVoiceStatus({
                            voiceStudent,
                            link: voiceStudent ? lessonVoice.links[voiceStudent.peerId] : undefined,
                            speaking: voiceStudent ? Boolean(lessonVoice.speaking[voiceStudent.peerId]) : false,
                          })}
                        />
                      )}
                      {showVoiceStatus && voiceStudent && (
                        <button
                          type="button"
                          className={`live-roster-mic${voiceStudent.allowed ? " stop" : ""}`}
                          disabled={voiceRosterBusyId === student.studentId}
                          onClick={() => changeStudentMic(student.studentId, !voiceStudent.allowed)}
                        >
                          {tVoice(voiceStudent.allowed ? "roster.stopMic" : "roster.allowMic")}
                        </button>
                      )}
                      {showVideoStatus && voiceStudent && (
                        <>
                          <span
                            className={`live-roster-camera ${voiceStudent.camera || "off"}`}
                            title={tVoice(
                              voiceStudent.cameraOffByStudent && !voiceStudent.cameraWanted
                                ? "video.roster.offByStudent"
                                : `video.roster.${voiceStudent.camera || "off"}`,
                            )}
                          >
                            {tVoice(
                              voiceStudent.cameraOffByStudent && !voiceStudent.cameraWanted
                                ? "video.roster.offByStudent"
                                : `video.roster.${voiceStudent.camera || "off"}`,
                            )}
                          </span>
                          <button
                            type="button"
                            className={`live-roster-mic live-roster-cam${voiceStudent.cameraWanted ? " stop" : ""}`}
                            aria-label={tVoice(
                              voiceStudent.cameraWanted
                                ? "video.roster.turnOff"
                                : "video.roster.turnOn",
                            )}
                            title={tVoice(
                              voiceStudent.cameraWanted
                                ? "video.roster.turnOff"
                                : "video.roster.turnOn",
                            )}
                            disabled={voiceCameraBusyId === student.studentId}
                            onClick={() =>
                              changeStudentCamera(
                                student.studentId,
                                !voiceStudent.cameraWanted,
                              )
                            }
                          >
                            {tVoice(
                              voiceStudent.cameraWanted
                                ? "video.roster.stopShort"
                                : "video.roster.startShort",
                            )}
                          </button>
                        </>
                      )}
                      <small>{student.presence.replace("_", " ")}</small>
                    </div>
                  );
                })}
                {currentRoster.length === 0 && (
                  <p className="live-sidebar-empty">No class roster found.</p>
                )}
              </div>
              {session?.forChosenStudents && sessionStatus !== "ended" && (
                <LetStudentIn
                  sessionId={sessionId}
                  classId={session.classId}
                  roster={currentRoster}
                />
              )}
              {voiceRosterError && (
                <p className="live-voice-card-error" role="alert">
                  {voiceRosterError}
                </p>
              )}
              {voiceCameraError && (
                <p className="live-voice-card-error" role="alert">
                  {voiceCameraError}
                </p>
              )}
            </div>
            {isTeacher && slide?.question && state?.teacherAnswer && (
              <div className="live-control-card">
                <h2>Teacher answer key</h2>
                {/* answerText describes every kind's key; written answers have none until you mark them. */}
                <p>{state.teacherAnswer.answerText || "No objective key — you mark this answer yourself."}</p>
                {state.teacherAnswer.explanation && (
                  <p>{state.teacherAnswer.explanation}</p>
                )}
                <small>Teacher only · not shown on the presentation</small>
              </div>
            )}
            {sessionStatus === "ended" &&
              (isTeacher ||
                ["admin", "department_principal"].includes(user?.role)) && (
                <div className="live-control-card live-review-actions">
                  <h2>Session complete</h2>
                  <button
                    className="live-session-primary full-width"
                    onClick={() =>
                      navigate(
                        `/portal/live-lessons/sessions/${sessionId}/report`,
                      )
                    }
                  >
                    View session report
                  </button>
                  <button
                    className="live-session-secondary full-width"
                    onClick={() =>
                      navigate(
                        `/portal/live-lessons/sessions/${sessionId}/replay`,
                      )
                    }
                  >
                    Replay lesson
                  </button>
                  {isTeacher && (
                    <div className="live-session-replay-sharing">
                      <div>
                        <strong>Student replay access</strong>
                        <span>
                          Share this lesson replay with students in this class.
                        </span>
                      </div>
                      <label>
                        <input
                          type="checkbox"
                          checked={session.replayAvailable === true}
                          disabled={replayAvailabilitySaving}
                          onChange={(event) =>
                            updateReplayAvailability(event.target.checked)
                          }
                        />
                        {replayAvailabilitySaving
                          ? "Saving…"
                          : session.replayAvailable
                            ? "Available to students"
                            : "Not shared"}
                      </label>
                      {replayAvailabilityError && (
                        <p role="alert">{replayAvailabilityError}</p>
                      )}
                    </div>
                  )}
                </div>
              )}
            </>
            )}
          </aside>
        ) : (
          sessionStatus === "waiting" && (
            <aside className="live-student-waiting">
              <span className="live-waiting-pulse" />
              <h2>Waiting for your teacher</h2>
              <p>Your lesson will appear here as soon as the teacher starts.</p>
            </aside>
          )
        )}
      </div>
    </main>
  );
};

export default LiveLessonSessionPage;
