import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useSelector } from "react-redux";
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
} from "@mui/material";
import { HiOutlineSignal } from "react-icons/hi2";
import { selectUser } from "../../store/slices/authSlice";
import { useFeatureNamespaces } from "../../i18n/useFeatureNamespaces";
import api from "../../config/api";
import { buildMessagesRealtimeUrl } from "../../api/messagesApi";
import { MessagesRealtimeService } from "../../services/messagesRealtimeService";
import "./StudentLiveLessonPopup.css";

const LIVE_LESSON_CHECK_MS = 60000;

const StudentLiveLessonPopup = () => {
  const { t } = useFeatureNamespaces("liveLessonStudent");
  const user = useSelector(selectUser);
  const location = useLocation();
  const navigate = useNavigate();
  const [sessions, setSessions] = useState([]);
  const [dismissedSessionIds, setDismissedSessionIds] = useState(() => new Set());
  const [joiningSessionId, setJoiningSessionId] = useState("");
  const [joinError, setJoinError] = useState("");
  const isStudent = user?.role === "student";
  const currentSessionId = useMemo(
    () => location.pathname.match(/\/portal\/live-lessons\/student\/([^/]+)/)?.[1],
    [location.pathname],
  );

  const loadSessions = useCallback(async () => {
    try {
      const response = await api.get("/live/sessions/available");
      setSessions(response.data?.data?.sessions || []);
    } catch {
      // A transient polling failure should not interrupt the student's current page.
    }
  }, []);

  useEffect(() => {
    if (
      !isStudent ||
      import.meta.env.VITE_LIVE_LESSONS_ENABLED !== "true"
    ) {
      setSessions([]);
      return undefined;
    }

    loadSessions();
    // The server announces a started lesson on the app's realtime socket; a slow check while
    // the page is visible covers a dropped socket, and coming back to the tab or back online
    // checks at once.
    const realtime = new MessagesRealtimeService({
      eventPrefix: "live-lesson.",
      onEvent: () => {
        void loadSessions();
      },
    });
    const realtimeUrl = buildMessagesRealtimeUrl();
    if (realtimeUrl) realtime.connect(realtimeUrl);
    const poll = window.setInterval(() => {
      if (document.visibilityState === "visible") void loadSessions();
    }, LIVE_LESSON_CHECK_MS);
    const checkNow = () => {
      if (document.visibilityState === "visible") void loadSessions();
    };
    document.addEventListener("visibilitychange", checkNow);
    window.addEventListener("online", checkNow);
    return () => {
      realtime.dispose();
      window.clearInterval(poll);
      document.removeEventListener("visibilitychange", checkNow);
      window.removeEventListener("online", checkNow);
    };
  }, [isStudent, loadSessions]);

  const activeSession = sessions.find(
    (session) =>
      session._id !== currentSessionId &&
      !dismissedSessionIds.has(session._id),
  );

  const dismiss = () => {
    if (activeSession) {
      setDismissedSessionIds((previous) => {
        const next = new Set(previous);
        next.add(activeSession._id);
        return next;
      });
    }
    setJoinError("");
  };

  const joinSession = async () => {
    if (!activeSession) return;
    setJoiningSessionId(activeSession._id);
    setJoinError("");
    try {
      const response = await api.post(
        `/live/sessions/${activeSession._id}/join`,
      );
      navigate(
        `/portal/live-lessons/student/${response.data.data.sessionId}`,
      );
    } catch (requestError) {
      setJoinError(
        requestError.response?.data?.message ||
          t("popup.joinFailed"),
      );
      await loadSessions();
    } finally {
      setJoiningSessionId("");
    }
  };

  return (
    <Dialog
      open={Boolean(activeSession)}
      onClose={dismiss}
      aria-labelledby="student-live-lesson-title"
      aria-describedby="student-live-lesson-description"
      fullWidth
      maxWidth="sm"
    >
      {activeSession && (
        <>
          <DialogTitle
            id="student-live-lesson-title"
            className="student-live-popup-title"
          >
            <span className="student-live-popup-icon">
              <HiOutlineSignal aria-hidden="true" />
            </span>
            Your live lesson has started
          </DialogTitle>
          <DialogContent>
            <p id="student-live-lesson-description">
              <strong>{activeSession.title}</strong> is live
              {activeSession.classId?.name
                ? ` for ${activeSession.classId.name}`
                : ""}
              {activeSession.classId?.section
                ? ` · ${activeSession.classId.section}`
                : ""}
              . Join now to follow along with your class.
            </p>
            {joinError && (
              <div className="student-live-popup-error" role="alert">
                {joinError}
              </div>
            )}
          </DialogContent>
          <DialogActions className="student-live-popup-actions">
            <Button onClick={dismiss} disabled={Boolean(joiningSessionId)}>
              Not now
            </Button>
            <Button
              variant="contained"
              onClick={joinSession}
              disabled={Boolean(joiningSessionId)}
              startIcon={<HiOutlineSignal />}
            >
              {joiningSessionId ? t("popup.joining") : t("popup.join")}
            </Button>
          </DialogActions>
        </>
      )}
    </Dialog>
  );
};

export default StudentLiveLessonPopup;
