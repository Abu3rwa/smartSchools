import { useFeatureNamespaces } from "../../../i18n/useFeatureNamespaces";
import "./LiveVideoBox.css";

// Shown once to a student when video is available, so the browser's one camera prompt happens
// while the student is paying attention. Nothing is recorded; the track is released at once.
const LiveCameraPermissionCard = ({ state, busy, onAllow, onDismiss }) => {
  const { t } = useFeatureNamespaces("liveLessonVoice");
  const blocked = state === "blocked";
  return (
    <div className="live-camera-card" role="region" aria-label={t("video.permission.title")}>
      <p className="live-camera-card-title">{t("video.permission.title")}</p>
      <p className="live-camera-card-text">
        {blocked ? t("video.permission.blocked") : t("video.permission.body")}
      </p>
      <div className="live-camera-card-actions">
        <button className="live-camera-card-allow" type="button" disabled={busy} onClick={onAllow}>
          {busy
            ? t("video.permission.allowing")
            : blocked
              ? t("video.permission.retry")
              : t("video.permission.allow")}
        </button>
        <button className="live-camera-card-dismiss" type="button" onClick={onDismiss}>
          {t("video.permission.notNow")}
        </button>
      </div>
    </div>
  );
};

export default LiveCameraPermissionCard;
