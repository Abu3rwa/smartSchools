import { HiOutlineMicrophone, HiOutlineSpeakerWave } from "react-icons/hi2";
import { useFeatureNamespaces } from "../../../i18n/useFeatureNamespaces";
import "./LiveVoiceChip.css";

const LiveVoiceChip = ({ role, chip, onTapToHear, onRetryMic, onToggleMic }) => {
  const { t } = useFeatureNamespaces("liveLessonVoice");
  if (!chip) return null;
  const Icon = role === "teacher" ? HiOutlineMicrophone : HiOutlineSpeakerWave;
  const label = t(chip.key, chip.values);
  const onAction =
    chip.action === "tapToHear"
      ? onTapToHear
      : chip.action === "retryMic"
        ? onRetryMic || onToggleMic
        : onToggleMic;
  return (
    <div
      className={`live-voice-chip ${chip.tone}`}
      role="status"
      aria-live="polite"
      aria-label={`${t(`label.${role}`)}: ${label}`}
    >
      <Icon className="live-voice-chip-icon" aria-hidden="true" />
      <span className="live-voice-chip-label" title={label}>
        {label}
      </span>
      {chip.speaking && <span className="live-voice-speaking-dot" aria-hidden="true" />}
      {chip.action && (
        <button className="live-voice-chip-action" type="button" onClick={onAction}>
          {t(`actions.${chip.action}`)}
        </button>
      )}
    </div>
  );
};

export default LiveVoiceChip;
