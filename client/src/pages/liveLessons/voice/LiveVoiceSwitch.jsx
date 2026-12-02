import { useFeatureNamespaces } from "../../../i18n/useFeatureNamespaces";
import "./LiveVoiceChip.css";

const LiveVoiceSwitch = ({ enabled, busy, error, onChange }) => {
  const { t } = useFeatureNamespaces("liveLessonVoice");
  return (
    <div className="live-control-card live-voice-card">
      <h2>{t("voiceCard.title")}</h2>
      <p>{t("voiceCard.description")}</p>
      <button
        type="button"
        role="switch"
        aria-checked={enabled}
        className={`live-voice-switch${enabled ? " on" : ""}`}
        disabled={busy}
        onClick={() => onChange(!enabled)}
      >
        <span className="live-voice-switch-track" aria-hidden="true">
          <span className="live-voice-switch-thumb" />
        </span>
        <span>{enabled ? t("voiceCard.switchOn") : t("voiceCard.switchOff")}</span>
      </button>
      {error && (
        <p className="live-voice-card-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
};

export default LiveVoiceSwitch;
