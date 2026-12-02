import { useFeatureNamespaces } from "../../../../i18n/useFeatureNamespaces";

const ASSIGNMENT_TYPES = ["quiz", "test", "homework", "classwork", "project"];
const LIVE_LESSON_MODES = ["off", "teaching_only", "full"];

const SettingsRow = ({ label, hint, children }) => (
  <div className="admin-ae-setting-row">
    <label>
      {label}
      {hint && <small className="admin-ae-setting-hint">{hint}</small>}
    </label>
    <div style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>{children}</div>
  </div>
);

const EvidenceSettings = ({ settings, updateSettingField }) => {
  const { t } = useFeatureNamespaces("curriculumLoop");
  const evidence = settings?.evidence || {};
  const assignmentTypes = evidence.assignmentTypes || {};

  const typeLabel = (key) => t(`settings.evidence.types.${key}`);
  const liveMode = evidence.liveLessons || "teaching_only";

  return (
    <div className="admin-ae-policy">
      <strong style={{ fontSize: "0.95rem", marginTop: "0.75rem" }}>{t("settings.evidence.heading")}</strong>
      <p className="admin-ae-setting-note">{t("settings.evidence.intro")}</p>

      <strong style={{ fontSize: "0.9rem", marginTop: "0.75rem" }}>{t("settings.evidence.typesHeading")}</strong>
      {ASSIGNMENT_TYPES.map((key) => (
        <SettingsRow key={key} label={typeLabel(key)}>
          <button
            type="button"
            role="switch"
            aria-checked={assignmentTypes[key] === true}
            aria-label={typeLabel(key)}
            className={`admin-ae-toggle ${assignmentTypes[key] === true ? "on" : "off"}`}
            onClick={() => updateSettingField(`evidence.assignmentTypes.${key}`, assignmentTypes[key] !== true)}
          />
        </SettingsRow>
      ))}

      <SettingsRow label={t("settings.evidence.liveLessons")} hint={t("settings.evidence.hints.liveLessons")}>
        <select
          className="admin-ae-select"
          aria-label={t("settings.evidence.liveLessons")}
          value={liveMode}
          onChange={(event) => updateSettingField("evidence.liveLessons", event.target.value)}
        >
          {LIVE_LESSON_MODES.map((mode) => (
            <option key={mode} value={mode}>{t(`settings.evidence.liveModes.${mode}`)}</option>
          ))}
        </select>
      </SettingsRow>

      <SettingsRow label={t("settings.evidence.gradebookMarks")} hint={t("settings.evidence.hints.gradebookMarks")}>
        <button
          type="button"
          role="switch"
          aria-checked={evidence.gradebookMarks === true}
          aria-label={t("settings.evidence.gradebookMarks")}
          className={`admin-ae-toggle ${evidence.gradebookMarks === true ? "on" : "off"}`}
          onClick={() => updateSettingField("evidence.gradebookMarks", evidence.gradebookMarks !== true)}
        />
      </SettingsRow>
    </div>
  );
};

export default EvidenceSettings;
