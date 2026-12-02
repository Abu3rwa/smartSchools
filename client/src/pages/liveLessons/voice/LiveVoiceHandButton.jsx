import { HiOutlineHandRaised } from "react-icons/hi2";
import { useFeatureNamespaces } from "../../../i18n/useFeatureNamespaces";
import "./LiveVoiceChip.css";

const LiveVoiceHandButton = ({ raised, onToggle }) => {
  const { t } = useFeatureNamespaces("liveLessonVoice");
  const label = raised ? t("hand.lower") : t("hand.raise");
  return (
    <button
      type="button"
      className={`live-voice-hand${raised ? " raised" : ""}`}
      aria-pressed={raised}
      aria-label={label}
      title={label}
      onClick={onToggle}
    >
      <HiOutlineHandRaised aria-hidden="true" />
    </button>
  );
};

export default LiveVoiceHandButton;
