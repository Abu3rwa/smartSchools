import { useFeatureNamespaces } from "../../../../i18n/useFeatureNamespaces";
import EvidenceSettings from "./EvidenceSettings";

const AGGREGATIONS = ["latest", "decaying_average", "median_last_3"];
const REASSESSMENT_SCORINGS = ["latest", "highest_of_last_two"];

const FIELD_LABEL_KEYS = {
  levelCount: "settings.policy.fields.levelCount",
  meetsPercent: "settings.policy.fields.meetsPercent",
  developingPercent: "settings.policy.fields.developingPercent",
  "sufficiency.instructionalMinPoints": "settings.policy.fields.instructionalMinPoints",
  "sufficiency.reportedMinPoints": "settings.policy.fields.reportedMinPoints",
  "sufficiency.reportedMinOccasions": "settings.policy.fields.reportedMinOccasions",
  aggregation: "settings.policy.fields.aggregation",
  latestWeight: "settings.policy.fields.latestWeight",
  consistencyLevelJump: "settings.policy.fields.consistencyLevelJump",
  "reassessment.maxPerStandard": "settings.policy.fields.reassessmentMax",
  "reassessment.scoring": "settings.policy.fields.reassessmentScoring",
  "reassessment.correctiveRequired": "settings.policy.fields.correctiveRequired",
  "assignmentTypes.quiz": "settings.evidence.types.quiz",
  "assignmentTypes.test": "settings.evidence.types.test",
  "assignmentTypes.homework": "settings.evidence.types.homework",
  "assignmentTypes.classwork": "settings.evidence.types.classwork",
  "assignmentTypes.project": "settings.evidence.types.project",
  liveLessons: "settings.evidence.liveLessons",
  gradebookMarks: "settings.evidence.gradebookMarks",
};

// History stores raw modes, so label them for the reader instead of showing
// year_level / teaching_only / off.
const EVIDENCE_MODE_LABEL_KEYS = {
  year_level: "settings.evidence.modes.yearLevel",
  teaching_only: "settings.evidence.modes.teachingOnly",
  off: "settings.evidence.modes.off",
};

const SettingsRow = ({ label, hint, children }) => (
  <div className="admin-ae-setting-row">
    <label>
      {label}
      {hint && <small className="admin-ae-setting-hint">{hint}</small>}
    </label>
    <div style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>{children}</div>
  </div>
);

const NumberField = ({ value, min, max, step = 1, disabled, onChange, label }) => (
  <input
    type="number"
    min={min}
    max={max}
    step={step}
    value={value}
    disabled={disabled}
    aria-label={label}
    onChange={(event) => onChange(Number(event.target.value))}
    style={{ width: "80px", border: "1px solid var(--border-color, #d1d5db)", borderRadius: "6px", padding: "0.3rem" }}
  />
);

const AssessmentPolicySettings = ({ settings, updateSettingField }) => {
  const { t } = useFeatureNamespaces("curriculumLoop");
  const policy = settings?.assessmentPolicy || {};
  const sufficiency = policy.sufficiency || {};
  const reassessment = policy.reassessment || {};
  const history = Array.isArray(settings?.assessmentPolicyHistory)
    ? settings.assessmentPolicyHistory.slice(-5).reverse()
    : [];

  const field = (path, value) => updateSettingField(`assessmentPolicy.${path}`, value);
  const fieldLabel = (path) => (FIELD_LABEL_KEYS[path] ? t(FIELD_LABEL_KEYS[path]) : path);
  const formatChangeValue = (path, value) => {
    if (value === null || value === undefined) return "—";
    if (path.startsWith("assignmentTypes.")) {
      const labelKey = EVIDENCE_MODE_LABEL_KEYS[value];
      return labelKey ? t(labelKey) : String(value);
    }
    if (path === "liveLessons") return t(`settings.evidence.liveModes.${value}`);
    return String(value);
  };

  return (
    <div className="admin-ae-policy">
      <EvidenceSettings settings={settings} updateSettingField={updateSettingField} />

      <strong style={{ fontSize: "0.95rem", marginTop: "0.75rem" }}>{t("settings.policy.heading")}</strong>
      <p className="admin-ae-setting-note">{t("settings.policy.intro")}</p>

      <SettingsRow label={fieldLabel("levelCount")} hint={t("settings.policy.hints.levelCount")}>
        <select
          className="admin-ae-select"
          aria-label={fieldLabel("levelCount")}
          value={policy.levelCount ?? 4}
          onChange={(event) => field("levelCount", Number(event.target.value))}
        >
          {[3, 4, 5].map((count) => (
            <option key={count} value={count}>{count}</option>
          ))}
        </select>
      </SettingsRow>

      <SettingsRow label={fieldLabel("meetsPercent")} hint={t("settings.policy.hints.meetsPercent")}>
        <NumberField value={policy.meetsPercent ?? 80} min={70} max={90} label={fieldLabel("meetsPercent")} onChange={(v) => field("meetsPercent", v)} />
        <span>%</span>
      </SettingsRow>

      <SettingsRow label={fieldLabel("developingPercent")} hint={t("settings.policy.hints.developingPercent")}>
        <NumberField value={policy.developingPercent ?? 50} min={40} max={60} label={fieldLabel("developingPercent")} onChange={(v) => field("developingPercent", v)} />
        <span>%</span>
      </SettingsRow>

      <strong style={{ fontSize: "0.9rem", marginTop: "0.75rem" }}>{t("settings.policy.sufficiencyHeading")}</strong>
      <SettingsRow label={fieldLabel("sufficiency.instructionalMinPoints")} hint={t("settings.policy.hints.instructionalMinPoints")}>
        <NumberField
          value={sufficiency.instructionalMinPoints ?? 3}
          min={1}
          max={6}
          label={fieldLabel("sufficiency.instructionalMinPoints")}
          onChange={(v) => field("sufficiency.instructionalMinPoints", v)}
        />
      </SettingsRow>
      <SettingsRow label={fieldLabel("sufficiency.reportedMinPoints")} hint={t("settings.policy.hints.reportedMinPoints")}>
        <NumberField
          value={sufficiency.reportedMinPoints ?? 6}
          min={4}
          max={20}
          label={fieldLabel("sufficiency.reportedMinPoints")}
          onChange={(v) => field("sufficiency.reportedMinPoints", v)}
        />
      </SettingsRow>
      <SettingsRow label={fieldLabel("sufficiency.reportedMinOccasions")} hint={t("settings.policy.hints.reportedMinOccasions")}>
        <NumberField
          value={sufficiency.reportedMinOccasions ?? 2}
          min={1}
          max={4}
          label={fieldLabel("sufficiency.reportedMinOccasions")}
          onChange={(v) => field("sufficiency.reportedMinOccasions", v)}
        />
      </SettingsRow>

      <SettingsRow label={fieldLabel("aggregation")} hint={t("settings.policy.hints.aggregation")}>
        <select
          className="admin-ae-select"
          aria-label={fieldLabel("aggregation")}
          value={policy.aggregation ?? "latest"}
          onChange={(event) => field("aggregation", event.target.value)}
        >
          {AGGREGATIONS.map((option) => (
            <option key={option} value={option}>{t(`settings.policy.aggregations.${option}`)}</option>
          ))}
        </select>
      </SettingsRow>

      <SettingsRow label={fieldLabel("latestWeight")} hint={t("settings.policy.hints.latestWeight")}>
        <NumberField
          value={policy.latestWeight ?? 0.65}
          min={0.5}
          max={0.8}
          step={0.05}
          label={fieldLabel("latestWeight")}
          onChange={(v) => field("latestWeight", v)}
        />
      </SettingsRow>

      <SettingsRow label={fieldLabel("consistencyLevelJump")} hint={t("settings.policy.hints.consistencyLevelJump")}>
        <NumberField
          value={policy.consistencyLevelJump ?? 2}
          min={1}
          max={4}
          label={fieldLabel("consistencyLevelJump")}
          onChange={(v) => field("consistencyLevelJump", v)}
        />
      </SettingsRow>

      <strong style={{ fontSize: "0.9rem", marginTop: "0.75rem" }}>{t("settings.policy.reassessmentHeading")}</strong>
      <SettingsRow label={fieldLabel("reassessment.maxPerStandard")} hint={t("settings.policy.hints.reassessmentMax")}>
        <NumberField
          value={reassessment.maxPerStandard ?? 2}
          min={0}
          max={10}
          label={fieldLabel("reassessment.maxPerStandard")}
          onChange={(v) => field("reassessment.maxPerStandard", v)}
        />
      </SettingsRow>
      <SettingsRow label={fieldLabel("reassessment.scoring")} hint={t("settings.policy.hints.reassessmentScoring")}>
        <select
          className="admin-ae-select"
          aria-label={fieldLabel("reassessment.scoring")}
          value={reassessment.scoring ?? "latest"}
          onChange={(event) => field("reassessment.scoring", event.target.value)}
        >
          {REASSESSMENT_SCORINGS.map((option) => (
            <option key={option} value={option}>{t(`settings.policy.reassessmentScorings.${option}`)}</option>
          ))}
        </select>
      </SettingsRow>
      <SettingsRow label={fieldLabel("reassessment.correctiveRequired")} hint={t("settings.policy.hints.correctiveRequired")}>
        <button
          type="button"
          role="switch"
          aria-checked={reassessment.correctiveRequired !== false}
          aria-label={fieldLabel("reassessment.correctiveRequired")}
          className={`admin-ae-toggle ${reassessment.correctiveRequired !== false ? "on" : "off"}`}
          onClick={() => field("reassessment.correctiveRequired", reassessment.correctiveRequired === false)}
        />
      </SettingsRow>

      <strong style={{ fontSize: "0.9rem", marginTop: "0.75rem" }}>{t("settings.policy.historyHeading")}</strong>
      {history.length === 0 ? (
        <p className="admin-ae-setting-note">{t("settings.policy.historyEmpty")}</p>
      ) : (
        <ul className="admin-ae-policy-history">
          {history.map((entry, index) => (
            <li key={`${entry.at ? String(entry.at) : "entry"}_${index}`}>
              <span className="admin-ae-policy-history-date">
                {entry.at ? new Date(entry.at).toISOString().slice(0, 10) : "—"}
              </span>
              <span className="admin-ae-policy-history-changes">
                {entry.changes.map((change) => (
                  <span key={change.path} className="admin-ae-policy-history-change">
                    {fieldLabel(change.path)}: {formatChangeValue(change.path, change.from)} → {formatChangeValue(change.path, change.to)}
                  </span>
                ))}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default AssessmentPolicySettings;
