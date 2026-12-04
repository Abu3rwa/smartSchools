import { HiOutlineVideoCamera } from "react-icons/hi2";
import { useFeatureNamespaces } from "../../../i18n/useFeatureNamespaces";
import "./LiveVoiceChip.css";
import "./LiveVideoBox.css";

// The teacher's own camera next to the mic button. The student version is a labelled
// "Turn off my camera" button shown while their camera is on.
const LiveCameraButton = ({ available, on, busy, onToggle, labelled = false }) => {
  const { t } = useFeatureNamespaces("liveLessonVoice");
  if (!available) return null;
  const label = on ? t("video.teacherButton.off") : t("video.teacherButton.on");
  if (labelled) {
    return (
      <button
        type="button"
        className="live-video-label-button"
        aria-pressed={on}
        title={t("video.self.turnOff")}
        disabled={busy}
        onClick={onToggle}
      >
        {t("video.self.turnOff")}
      </button>
    );
  }
  return (
    <button
      type="button"
      className={`live-voice-camera${on ? " on" : ""}`}
      aria-pressed={on}
      aria-label={label}
      title={label}
      disabled={busy}
      onClick={onToggle}
    >
      <span className="live-voice-camera-glyph" aria-hidden="true">
        <HiOutlineVideoCamera />
        <span className="live-voice-camera-slash" />
      </span>
    </button>
  );
};

export default LiveCameraButton;
