import { useEffect, useRef } from "react";
import { useFeatureNamespaces } from "../../../i18n/useFeatureNamespaces";
import "./LiveVideoBox.css";

// One camera box. Video is always muted here: sound comes only from the voice audio elements.
const LiveVideoTile = ({ stream, label, status = "off", action }) => {
  const { t } = useFeatureNamespaces("liveLessonVoice");
  const videoRef = useRef(null);

  useEffect(() => {
    const element = videoRef.current;
    if (!element) return;
    const next = stream || null;
    if (element.srcObject !== next) element.srcObject = next;
    if (next) element.play?.().catch(() => {});
  }, [stream]);

  const statusText = t(`video.tile.${status}`, { defaultValue: t("video.tile.off") });
  return (
    <div className={`live-video-tile${stream ? " live" : " dark"}`}>
      {stream ? (
        <video
          ref={videoRef}
          className="live-video-tile-video"
          muted
          playsInline
          autoPlay
          aria-label={label}
        />
      ) : (
        <span className="live-video-tile-status">{statusText}</span>
      )}
      {stream && status !== "on" && (
        <span className="live-video-tile-badge">{statusText}</span>
      )}
      <span className="live-video-tile-name" title={label}>
        {label}
      </span>
      {action && (
        <button
          type="button"
          className={`live-video-tile-action${action.pressed ? " on" : ""}`}
          aria-label={action.label}
          title={action.label}
          disabled={action.busy}
          onClick={action.onClick}
        >
          {action.text}
        </button>
      )}
    </div>
  );
};

export default LiveVideoTile;
