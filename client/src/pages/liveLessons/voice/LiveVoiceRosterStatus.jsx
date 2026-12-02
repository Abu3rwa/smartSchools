import { useFeatureNamespaces } from "../../../i18n/useFeatureNamespaces";
import "./LiveVoiceChip.css";

const LiveVoiceRosterStatus = ({ status }) => {
  const { t } = useFeatureNamespaces("liveLessonVoice");
  if (!status) return null;
  return <span className={`live-roster-voice ${status}`}>{t(`roster.${status}`)}</span>;
};

export default LiveVoiceRosterStatus;
