import { useId, useState } from "react";
import { bandFor, countedWork, fieldValue, reportBands, teachingBands } from "./settingsModel";
import { useSettingsForm } from "./settingsFormContext";

const Tile = ({ question, section, tone = null, children }) => {
  const { goToSection } = useSettingsForm();
  return (
    <li className={`ae-set-tile${tone ? ` is-${tone}` : ""}`}>
      <h3>
        <a href={`#ae-settings-${section}`} onClick={(event) => { event.preventDefault(); goToSection(section); }}>{question}</a>
      </h3>
      {children}
    </li>
  );
};

const ScoreCheck = () => {
  const { settings, errors, t } = useSettingsForm();
  const uid = useId();
  const [score, setScore] = useState("77");
  const value = Number(score);
  const valid = score !== "" && value >= 0 && value <= 100;
  const teachingValid = !errors.teachingNotYet && !errors.teachingMeets && !errors.teachingExceeds;
  const reportValid = !errors.reportDeveloping && !errors.reportMeets;
  const results = [
    {
      label: fieldValue(settings, "useNewScoring") ? t("settings.tryScore.teaching") : t("settings.tryScore.teachingOff"),
      band: teachingValid && valid ? bandFor(teachingBands(settings), value) : null,
      names: "unitResults.teaching.status",
    },
    {
      label: t("settings.tryScore.report"),
      band: reportValid && valid ? bandFor(reportBands(settings), value) : null,
      names: "unitResults.reportedLevels",
    },
  ];
  return (
    <div className="ae-set-try">
      <div className="ae-set-try-input">
        <label htmlFor={uid}>{t("settings.tryScore.label")}</label>
        <span className="ae-set-number">
          <input id={uid} type="number" min="0" max="100" inputMode="numeric" className="ae-set-input" value={score} aria-describedby={`${uid}-hint`} onChange={(event) => setScore(event.target.value)} />
          <span className="ae-set-unit">%</span>
        </span>
      </div>
      <dl aria-live="polite">
        {results.map(({ label, band, names }) => (
          <div key={names}>
            <dt>{label}</dt>
            <dd>
              <span className={`ae-set-swatch is-${band?.tone || "none"}`} aria-hidden="true" />
              {band ? t(`${names}.${band.key}`) : "—"}
            </dd>
          </div>
        ))}
      </dl>
      <p id={`${uid}-hint`} className="ae-set-help">{t("settings.tryScore.hint")}</p>
    </div>
  );
};

const SummaryCard = ({ dirty, lastChange }) => {
  const { settings, fieldLabel, language, t } = useSettingsForm();
  const work = countedWork(settings);
  const newScoring = fieldValue(settings, "useNewScoring") === true;
  const list = (ids) => new Intl.ListFormat(language, { type: "conjunction" }).format(ids.map(fieldLabel));

  let teachingKey = "teachingCurrent";
  if (newScoring) {
    teachingKey = fieldValue(settings, "evidenceRule") === "last_n_questions" ? "teachingQuestions" : "teachingLive";
  }

  return (
    <section className="ae-set-card ae-set-summary" aria-labelledby="ae-settings-overview-title">
      <div className="ae-set-group-head">
        <h2 id="ae-settings-overview-title" tabIndex={-1}>{t("settings.summary.heading")}</h2>
        {dirty && <span className="ae-set-badge is-unsaved">{t("settings.summary.unsaved")}</span>}
      </div>
      <ul className="ae-set-tiles">
        <Tile question={t("settings.summary.counts.question")} section="counts">
          <p>
            {work.report.length > 0
              ? t("settings.summary.counts.report", { list: list(work.report) })
              : t("settings.summary.counts.reportNone")}
          </p>
          {work.teachingOnly.length > 0 && <p>{t("settings.summary.counts.teachingOnly", { list: list(work.teachingOnly) })}</p>}
          {work.off.length > 0 && <p>{t("settings.summary.counts.off", { list: list(work.off) })}</p>}
        </Tile>
        <Tile question={t("settings.summary.level.question")} section="teaching">
          <p>{t(`settings.summary.level.${teachingKey}`, { meets: fieldValue(settings, "teachingMeets"), count: fieldValue(settings, "minQuestions") })}</p>
          <p>{t(`settings.summary.level.report.${fieldValue(settings, "aggregation")}`, { meets: fieldValue(settings, "reportMeets") })}</p>
        </Tile>
        <Tile question={t("settings.summary.version.question")} section="version" tone={newScoring ? "on" : null}>
          <p>{newScoring ? t("settings.summary.version.on") : t("settings.summary.version.off")}</p>
        </Tile>
        <Tile question={t("settings.summary.last.question")} section="history">
          {lastChange ? (
            <>
              <p>
                {lastChange.changes[0].label}: {lastChange.changes[0].text}
                {lastChange.changes.length > 1 && ` ${t("settings.summary.last.more", { count: lastChange.changes.length - 1 })}`}
              </p>
              <p className="ae-set-help">{lastChange.when}</p>
            </>
          ) : <p>{t("settings.summary.last.none")}</p>}
        </Tile>
      </ul>
      <ScoreCheck />
    </section>
  );
};

export default SummaryCard;
