import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import api from "../../../config/api";
import useClassStudents from "./useClassStudents";
import "./SessionAudience.css";

/** Opens a lesson for a few students to one more of the class. */
const LetStudentIn = ({ sessionId, classId, roster }) => {
  const { t } = useTranslation("respond");
  const id = useId();
  const { students, loading, failed, retry } = useClassStudents(classId);
  const [picked, setPicked] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const inside = new Set(roster.map((student) => String(student.studentId)));
  const outside = students.filter((student) => !inside.has(student.id));

  const letIn = async () => {
    setBusy(true);
    setMessage("");
    try {
      const response = await api.post(`/live/sessions/${sessionId}/participants`, { studentId: picked }, { skipErrorToast: true });
      setMessage(t("join.added", { name: response.data.data.student.name }));
      setPicked("");
    } catch {
      setMessage(t("join.addFailed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="live-let-in">
      <p>{t("join.onlyThese")}</p>
      {loading && <p role="status">{t("join.loading")}</p>}
      {failed && (
        <p role="alert">
          {t("join.loadFailed")}{" "}
          <button type="button" className="live-session-secondary" onClick={retry}>{t("join.retry")}</button>
        </p>
      )}
      {outside.length > 0 && (
        <>
          <label htmlFor={id}>{t("join.addOne")}</label>
          <div>
            <select id={id} value={picked} onChange={(event) => setPicked(event.target.value)}>
              <option value="">{t("join.pick")}</option>
              {outside.map((student) => <option key={student.id} value={student.id}>{student.name}</option>)}
            </select>
            <button type="button" className="live-session-secondary" onClick={letIn} disabled={!picked || busy}>
              {t(busy ? "join.adding" : "join.add")}
            </button>
          </div>
        </>
      )}
      {!loading && !failed && outside.length === 0 && <p>{t("join.everyoneIn")}</p>}
      <p role="status">{message}</p>
    </div>
  );
};

export default LetStudentIn;
