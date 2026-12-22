import { useTranslation } from "react-i18next";
import useClassStudents from "./useClassStudents";
import "./SessionAudience.css";

/** Who this session is for. `participantIds` is null for the whole class. */
const SessionAudience = ({ classId, participantIds, onChange }) => {
  const { t } = useTranslation("respond");
  const { students, loading, failed, retry } = useClassStudents(classId);
  const onlyChosen = participantIds !== null;
  const chosen = new Set(participantIds || []);

  const toggle = (studentId, isChosen) => {
    const next = new Set(chosen);
    if (isChosen) next.add(studentId);
    else next.delete(studentId);
    onChange([...next]);
  };

  return (
    <fieldset className="live-audience">
      <legend>{t("join.title")}</legend>
      <label>
        <input type="radio" name="live-audience" checked={!onlyChosen} onChange={() => onChange(null)} />
        <span>{t("join.class")}</span>
      </label>
      <label>
        <input type="radio" name="live-audience" checked={onlyChosen} onChange={() => onChange(participantIds || [])} />
        <span>{t("join.chosen")}</span>
      </label>
      {onlyChosen && (
        <div className="live-audience-students">
          <p>{chosen.size > 0 ? t("join.chosenText", { count: chosen.size }) : t("join.chooseFirst")}</p>
          {loading && <p role="status">{t("join.loading")}</p>}
          {failed && (
            <p role="alert">
              {t("join.loadFailed")}{" "}
              <button type="button" className="live-secondary-button" onClick={retry}>{t("join.retry")}</button>
            </p>
          )}
          {students.length > 0 && (
            <ul>
              {students.map((student) => (
                <li key={student.id}>
                  <label>
                    <input
                      type="checkbox"
                      checked={chosen.has(student.id)}
                      onChange={(event) => toggle(student.id, event.target.checked)}
                    />
                    <bdi>{student.name}</bdi>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </fieldset>
  );
};

export default SessionAudience;
