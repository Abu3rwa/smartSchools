import { HiOutlineMicrophone } from "react-icons/hi2";
import { useFeatureNamespaces } from "../../../i18n/useFeatureNamespaces";
import "./LiveVoiceChip.css";

const LiveVoiceMicButton = ({ available, ready, micStatus, micMuted, speaking, busy, onToggle }) => {
  const { t } = useFeatureNamespaces("liveLessonVoice");
  if (!available) return null;
  const muted = micStatus !== "on" || micMuted;
  const disabled = !ready || busy || micStatus === "starting";
  const action = muted ? t("micButton.unmute") : t("micButton.mute");
  const title = !ready ? t("micButton.voiceOff") : action;
  return (
    <button
      type="button"
      className={`live-voice-mic${muted ? " muted" : ""}${speaking && !muted ? " speaking" : ""}`}
      aria-pressed={muted}
      aria-label={t("micButton.mute")}
      title={title}
      disabled={disabled}
      onClick={onToggle}
    >
      <span className="live-voice-mic-glyph" aria-hidden="true">
        <HiOutlineMicrophone />
        <span className="live-voice-mic-slash" />
      </span>
    </button>
  );
};

export default LiveVoiceMicButton;
