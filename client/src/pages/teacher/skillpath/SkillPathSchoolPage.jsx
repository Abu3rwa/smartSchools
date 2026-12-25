import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useFeatureNamespaces } from "../../../i18n/useFeatureNamespaces";
import skillpathService from "../../../services/skillpathService";
import { skillpathError } from "../../skillpath/utils/skillpathErrors";
import { classLabel } from "./utils/teachingScope";
import "./skillpathTeacher.css";

const Rule = ({ name, info, checked, disabled, onChange, t, children }) => (
  <div className="spt-rule">
    <label>
      <span>
        <strong>{name}</strong>
        <span className="spt-muted">{info}</span>
      </span>
      <span className="spt-rule__switch">
        <input type="checkbox" checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} />
        <span>{t(checked ? "common.on" : "common.off")}</span>
      </span>
    </label>
    {children}
  </div>
);

const Weight = ({ value, busy, onSave, t }) => {
  const [text, setText] = useState(String(value));
  useEffect(() => { setText(String(value)); }, [value]);
  const number = Number(text);
  const valid = text.trim() !== "" && Number.isFinite(number) && number >= 0 && number <= 5;
  const save = () => {
    if (valid && number !== value) onSave(number);
    if (!valid) setText(String(value));
  };
  return (
    <label className="spt-weight">{t("school.weight")}
      <input
        type="number"
        className="spt-field"
        min="0"
        max="5"
        step="0.5"
        value={text}
        disabled={busy}
        aria-invalid={!valid}
        onChange={(event) => setText(event.target.value)}
        onBlur={save}
        onKeyDown={(event) => { if (event.key === "Enter") save(); }}
      />
    </label>
  );
};

const SkillPathSchoolPage = () => {
  const { t, i18n } = useFeatureNamespaces(["skillpath"]);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);

  const load = useCallback(async () => {
    setError("");
    try {
      setData(await skillpathService.getSchoolOverview());
    } catch (failure) {
      setError(skillpathError(t, i18n, failure, "errors.loadSchool"));
    }
  }, [t, i18n]);
  useEffect(() => { load(); }, [load]);

  const change = async (rules) => {
    setBusy(true);
    setSaved(false);
    setError("");
    try {
      const result = await skillpathService.updateSchoolRules(rules);
      setData((before) => ({ ...before, rules: result.rules }));
      setSaved(true);
    } catch (failure) {
      setError(skillpathError(t, i18n, failure));
    } finally {
      setBusy(false);
    }
  };

  if (!data) {
    return (
      <div className="spt-page" dir={i18n.dir()}>
        <h1>{t("school.title")}</h1>
        {error ? (
          <div className="spt-row">
            <p className="spt-error" role="alert">{error}</p>
            <button type="button" className="spt-button" onClick={load}>{t("common.retry")}</button>
          </div>
        ) : <p role="status">{t("common.loading")}</p>}
      </div>
    );
  }

  const { rules, classes } = data;
  const counts = rules.countInStatus;
  const kept = !rules.leaderboardChosen && rules.leaderboardClasses.length > 0;
  return (
    <div className="spt-page spt-page--narrow" dir={i18n.dir()}>
      <header>
        <Link className="spt-link" to="/portal/skillpath-studio">{t("check.back")}</Link>
        <h1>{t("school.title")}</h1>
        <p className="spt-muted">{t("school.week")}</p>
      </header>

      <section aria-labelledby="spt-classes">
        <h2 id="spt-classes">{t("school.byClass")}</h2>
        {classes.length === 0 ? <p className="spt-card">{t("school.noClasses")}</p> : (
          <div className="spt-table-wrap" tabIndex={0} role="region" aria-labelledby="spt-classes">
            <table className="spt-table">
              <thead>
                <tr>
                  <th scope="col">{t("school.cols.class")}</th>
                  <th scope="col">{t("school.cols.practised")}</th>
                  <th scope="col">{t("school.cols.enough")}</th>
                  <th scope="col">{t("school.cols.next")}</th>
                </tr>
              </thead>
              <tbody>
                {classes.map((row) => {
                  const name = classLabel(row);
                  return (
                    <tr key={row._id}>
                      <th scope="row"><Link className="spt-link" to={`/portal/skillpath-studio?class=${row._id}`} aria-label={t("school.open", { name })} dir="auto">{name}</Link></th>
                      <td>{t("teach.of", { part: row.practised, whole: row.students })}</td>
                      <td>{row.standards > 0 ? t("teach.of", { part: row.enough, whole: row.standards }) : "0"}</td>
                      <td className={row.next === "nothing" ? "spt-muted" : "spt-need"}>{t(`school.next.${row.next}`)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="spt-muted">{t("school.enoughHelp", { count: data.enoughQuestions })}</p>
      </section>

      <section className="spt-card" aria-labelledby="spt-rules" aria-busy={busy}>
        <div className="spt-head">
          <h2 id="spt-rules">{t("school.rules")}</h2>
          <span role="status" className="spt-muted">{saved ? t("school.saved") : ""}</span>
        </div>
        {error ? <p className="spt-error" role="alert">{error}</p> : null}
        {["ownGradeOnly", "classGoal", "leaderboard"].map((rule) => (
          <Rule
            key={rule}
            name={t(`school.${rule}.name`)}
            info={`${t(`school.${rule}.info`)}${rule === "leaderboard" && kept ? ` ${t("school.leaderboard.kept", { count: rules.leaderboardClasses.length })}` : ""}`}
            checked={rules[rule]}
            disabled={busy}
            onChange={(on) => change({ [rule]: on })}
            t={t}
          />
        ))}
        <Rule
          name={t("school.countInStatus.name")}
          info={t(counts.available ? "school.countInStatus.info" : "school.countInStatus.unavailable")}
          checked={counts.available && counts.on}
          disabled={busy || !counts.available}
          onChange={(on) => change({ countInStatus: { on } })}
          t={t}
        >
          {counts.available && counts.on ? <Weight value={counts.weight} busy={busy} onSave={(weight) => change({ countInStatus: { weight } })} t={t} /> : null}
        </Rule>
      </section>
    </div>
  );
};

export default SkillPathSchoolPage;
