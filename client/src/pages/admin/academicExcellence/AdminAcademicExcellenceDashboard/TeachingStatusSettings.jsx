import { useFeatureNamespaces } from "../../../../i18n/useFeatureNamespaces";
import { teachingStatusBandsProblem } from "./teachingStatusChecks";

// Mirrors utils/teachingStatusSettings.js on the server.
const SOURCE_KEYS = ["live_lesson", "in_app", "google_form", "homework", "classwork", "quiz"];
const EVIDENCE_RULES = ["live_plus_assignment", "last_n_questions"];
const SCORE_DISPLAYS = ["scale_0_4", "percent"];
const ABSENT_RULES = ["last_two_assignments", "early_read"];
const PERIODS = ["semester", "full_year"];
const PRE_CHECKS = ["ignore", "count"];
const ROUND_CLOSE_RULES = ["everyone_meets", "share"];
const MISSING_WORK_RULES = ["left_out", "zero"];

const SettingsRow = ({ label, hint, children }) => (
  <div className="admin-ae-setting-row">
    <label>
      {label}
      {hint && <small className="admin-ae-setting-hint">{hint}</small>}
    </label>
    <div style={{ display: "flex", gap: "0.5rem", alignItems: "center", flexWrap: "wrap" }}>{children}</div>
  </div>
);

const NumberField = ({ value, min, max, step = 1, onChange, label }) => (
  <input
    type="number"
    min={min}
    max={max}
    step={step}
    value={value ?? ""}
    aria-label={label}
    onChange={(event) => onChange(Number(event.target.value))}
    style={{ width: "80px", border: "1px solid var(--border-color, #d1d5db)", borderRadius: "6px", padding: "0.3rem" }}
  />
);

const Toggle = ({ on, label, onChange }) => (
  <button
    type="button"
    role="switch"
    aria-checked={on}
    aria-label={label}
    className={`admin-ae-toggle ${on ? "on" : "off"}`}
    onClick={() => onChange(!on)}
  />
);

const Select = ({ value, options, label, optionLabel, onChange }) => (
  <select
    className="admin-ae-select"
    aria-label={label}
    value={value}
    onChange={(event) => onChange(event.target.value)}
  >
    {options.map((option) => (
      <option key={option} value={option}>{optionLabel(option)}</option>
    ))}
  </select>
);

const TeachingStatusSettings = ({ settings, updateSettingField }) => {
  const { t } = useFeatureNamespaces("curriculumLoop");
  const teachingStatus = settings?.teachingStatus || {};
  const basic = teachingStatus.basic || {};
  const advanced = teachingStatus.advanced || {};
  const dropdown = basic.teacherViewDropdown || {};
  const bandsProblem = teachingStatusBandsProblem(teachingStatus);

  const k = (key) => t(`settings.teachingStatus.${key}`);
  const label = (key) => k(`fields.${key}`);
  const setBasic = (path, value) => updateSettingField(`teachingStatus.basic.${path}`, value);
  const setAdvanced = (path, value) => updateSettingField(`teachingStatus.advanced.${path}`, value);

  const sourceFlags = (group, values, setter) => SOURCE_KEYS.map((key) => (
    <SettingsRow key={`${group}-${key}`} label={k(`sources.${key}`)}>
      <Toggle on={values?.[key] !== false} label={k(`sources.${key}`)} onChange={(on) => setter(`${group}.${key}`, on)} />
    </SettingsRow>
  ));

  return (
    <div className="admin-ae-policy">
      <strong style={{ fontSize: "0.95rem", marginTop: "0.75rem" }}>{k("heading")}</strong>
      <p className="admin-ae-setting-note">{k("intro")}</p>
      <SettingsRow label={label("useNewScoring")} hint={k("hints.useNewScoring")}>
        <Toggle
          on={teachingStatus.useNewScoring === true}
          label={label("useNewScoring")}
          onChange={(on) => updateSettingField("teachingStatus.useNewScoring", on)}
        />
      </SettingsRow>
      {!teachingStatus.useNewScoring && <p className="admin-ae-setting-note">{k("notActive")}</p>}

      <strong style={{ fontSize: "0.9rem", marginTop: "0.5rem" }}>{k("basicHeading")}</strong>

      <SettingsRow label={label("evidenceRule")}>
        <Select
          value={basic.evidenceRule ?? "live_plus_assignment"}
          options={EVIDENCE_RULES}
          label={label("evidenceRule")}
          optionLabel={(option) => k(`options.evidenceRule.${option}`)}
          onChange={(value) => setBasic("evidenceRule", value)}
        />
      </SettingsRow>
      <SettingsRow label={label("minQuestions")} hint={k("hints.minQuestions")}>
        <NumberField value={basic.minQuestions ?? 10} min={1} max={50} label={label("minQuestions")} onChange={(v) => setBasic("minQuestions", v)} />
      </SettingsRow>
      <SettingsRow label={label("minSources")} hint={k("hints.minSources")}>
        <NumberField value={basic.minSources ?? 2} min={1} max={5} label={label("minSources")} onChange={(v) => setBasic("minSources", v)} />
      </SettingsRow>
      <SettingsRow label={label("teacherViewDropdown")} hint={k("hints.teacherViewDropdown")}>
        <Toggle on={dropdown.enabled !== false} label={label("teacherViewDropdown")} onChange={(on) => setBasic("teacherViewDropdown.enabled", on)} />
      </SettingsRow>
      <SettingsRow label={label("teacherViewDefault")}>
        <NumberField value={dropdown.defaultSources ?? 2} min={1} max={5} label={label("teacherViewDefault")} onChange={(v) => setBasic("teacherViewDropdown.defaultSources", v)} />
      </SettingsRow>
      <SettingsRow label={label("staleWeeks")} hint={k("hints.staleWeeks")}>
        <NumberField value={basic.staleWeeks ?? 4} min={1} max={52} label={label("staleWeeks")} onChange={(v) => setBasic("staleWeeks", v)} />
      </SettingsRow>
      <SettingsRow label={label("scoreDisplay")}>
        <Select
          value={basic.scoreDisplay ?? "scale_0_4"}
          options={SCORE_DISPLAYS}
          label={label("scoreDisplay")}
          optionLabel={(option) => k(`options.scoreDisplay.${option}`)}
          onChange={(value) => setBasic("scoreDisplay", value)}
        />
      </SettingsRow>
      <SettingsRow label={label("absentFromLive")}>
        <Select
          value={basic.absentFromLive ?? "last_two_assignments"}
          options={ABSENT_RULES}
          label={label("absentFromLive")}
          optionLabel={(option) => k(`options.absentFromLive.${option}`)}
          onChange={(value) => setBasic("absentFromLive", value)}
        />
      </SettingsRow>
      <SettingsRow label={label("meetsPercent")} hint={k("hints.meetsPercent")}>
        <NumberField value={basic.meetsPercent ?? 75} min={51} max={89} label={label("meetsPercent")} onChange={(v) => setBasic("meetsPercent", v)} />
        {bandsProblem && (
          <p className="admin-ae-setting-error" role="alert" style={{ color: "var(--status-error, #b91c1c)", margin: 0 }}>
            {t(
              bandsProblem.scope === "override"
                ? "settings.teachingStatus.bandsOrderErrorOverride"
                : "settings.teachingStatus.bandsOrderError",
              { notYet: bandsProblem.notYet, meets: bandsProblem.meets, exceeds: bandsProblem.exceeds, n: (bandsProblem.index ?? 0) + 1 }
            )}
          </p>
        )}
        <span>%</span>
      </SettingsRow>
      <SettingsRow label={label("standardsPeriod")}>
        <Select
          value={basic.standardsPeriod ?? "full_year"}
          options={PERIODS}
          label={label("standardsPeriod")}
          optionLabel={(option) => k(`options.period.${option}`)}
          onChange={(value) => setBasic("standardsPeriod", value)}
        />
      </SettingsRow>

      <strong style={{ fontSize: "0.9rem", marginTop: "0.5rem" }}>{k("sourcesHeading")}</strong>
      {sourceFlags("sources", basic.sources, setBasic)}

      <strong style={{ fontSize: "0.9rem", marginTop: "0.5rem" }}>{k("reportHeading")}</strong>
      <SettingsRow label={label("reportPeriod")}>
        <Select
          value={basic.reportPeriod ?? "semester"}
          options={PERIODS}
          label={label("reportPeriod")}
          optionLabel={(option) => k(`options.period.${option}`)}
          onChange={(value) => setBasic("reportPeriod", value)}
        />
      </SettingsRow>
      <p className="admin-ae-setting-note">{k("reportSourcesHeading")}</p>
      {SOURCE_KEYS.map((key) => (
        <SettingsRow key={`report-${key}`} label={k(`sources.${key}`)}>
          <Toggle
            on={basic.reportSources?.[key] === true}
            label={k(`sources.${key}`)}
            onChange={(on) => setBasic(`reportSources.${key}`, on)}
          />
        </SettingsRow>
      ))}

      <details style={{ marginTop: "0.75rem" }}>
        <summary style={{ cursor: "pointer", fontWeight: 600 }}>{k("advancedSummary")}</summary>

        <p className="admin-ae-setting-note">{k("hints.bands")}</p>
        <SettingsRow label={label("notYetPercent")}>
          <NumberField value={advanced.notYetPercent ?? 50} min={1} max={88} label={label("notYetPercent")} onChange={(v) => setAdvanced("notYetPercent", v)} />
          <span>%</span>
        </SettingsRow>
        <SettingsRow label={label("exceedsPercent")}>
          <NumberField value={advanced.exceedsPercent ?? 90} min={52} max={100} label={label("exceedsPercent")} onChange={(v) => setAdvanced("exceedsPercent", v)} />
          <span>%</span>
        </SettingsRow>
        <SettingsRow label={label("coverageMinPercent")} hint={k("hints.coverageMinPercent")}>
          <NumberField value={advanced.coverageMinPercent ?? 60} min={1} max={100} label={label("coverageMinPercent")} onChange={(v) => setAdvanced("coverageMinPercent", v)} />
          <span>%</span>
        </SettingsRow>

        <strong style={{ fontSize: "0.9rem" }}>{k("weightsHeading")}</strong>
        <p className="admin-ae-setting-note">{k("hints.weights")}</p>
        {SOURCE_KEYS.map((key) => (
          <SettingsRow key={`weight-${key}`} label={k(`sources.${key}`)}>
            <NumberField
              value={advanced.sourceWeights?.[key] ?? 1}
              min={0}
              max={5}
              step={0.5}
              label={k(`sources.${key}`)}
              onChange={(v) => setAdvanced(`sourceWeights.${key}`, v)}
            />
          </SettingsRow>
        ))}

        {["weightQuestionTypes", "requireProducedAnswer", "untaggedWarning", "manualOverride", "aiPracticeReviewRequired"].map((key) => (
          <SettingsRow key={key} label={label(key)}>
            <Toggle on={advanced[key] !== false} label={label(key)} onChange={(on) => setAdvanced(key, on)} />
          </SettingsRow>
        ))}
        <SettingsRow label={label("preChecks")}>
          <Select
            value={advanced.preChecks ?? "ignore"}
            options={PRE_CHECKS}
            label={label("preChecks")}
            optionLabel={(option) => k(`options.preChecks.${option}`)}
            onChange={(value) => setAdvanced("preChecks", value)}
          />
        </SettingsRow>
        <SettingsRow label={label("roundCloseRule")}>
          <Select
            value={advanced.roundCloseRule ?? "everyone_meets"}
            options={ROUND_CLOSE_RULES}
            label={label("roundCloseRule")}
            optionLabel={(option) => k(`options.roundCloseRule.${option}`)}
            onChange={(value) => setAdvanced("roundCloseRule", value)}
          />
        </SettingsRow>
        {advanced.roundCloseRule === "share" && (
          <SettingsRow label={label("roundCloseSharePercent")}>
            <NumberField value={advanced.roundCloseSharePercent ?? 80} min={50} max={100} label={label("roundCloseSharePercent")} onChange={(v) => setAdvanced("roundCloseSharePercent", v)} />
            <span>%</span>
          </SettingsRow>
        )}

        <strong style={{ fontSize: "0.9rem" }}>{k("flagHeading")}</strong>
        <SettingsRow label={label("roundsBeforeFlag")}>
          <NumberField value={advanced.roundsBeforeFlag ?? 2} min={1} max={5} label={label("roundsBeforeFlag")} onChange={(v) => setAdvanced("roundsBeforeFlag", v)} />
        </SettingsRow>
        <SettingsRow label={label("flagReminderDays")}>
          <NumberField value={advanced.flagReminderDays ?? 3} min={1} max={30} label={label("flagReminderDays")} onChange={(v) => setAdvanced("flagReminderDays", v)} />
        </SettingsRow>
        <SettingsRow label={label("escalateToCoordinator")}>
          <Toggle on={advanced.escalateToCoordinator === true} label={label("escalateToCoordinator")} onChange={(on) => setAdvanced("escalateToCoordinator", on)} />
        </SettingsRow>
        {advanced.escalateToCoordinator === true && (
          <SettingsRow label={label("escalateAfterDays")}>
            <NumberField value={advanced.escalateAfterDays ?? 7} min={1} max={60} label={label("escalateAfterDays")} onChange={(v) => setAdvanced("escalateAfterDays", v)} />
          </SettingsRow>
        )}

        <strong style={{ fontSize: "0.9rem" }}>{k("reportHeading")}</strong>
        <SettingsRow label={label("reportMissingWork")}>
          <Select
            value={advanced.reportMissingWork ?? "left_out"}
            options={MISSING_WORK_RULES}
            label={label("reportMissingWork")}
            optionLabel={(option) => k(`options.reportMissingWork.${option}`)}
            onChange={(value) => setAdvanced("reportMissingWork", value)}
          />
        </SettingsRow>
        <SettingsRow label={label("reportNewerQuizzesWeighMore")}>
          <Toggle on={advanced.reportNewerQuizzesWeighMore === true} label={label("reportNewerQuizzesWeighMore")} onChange={(on) => setAdvanced("reportNewerQuizzesWeighMore", on)} />
        </SettingsRow>
      </details>
    </div>
  );
};

export default TeachingStatusSettings;
