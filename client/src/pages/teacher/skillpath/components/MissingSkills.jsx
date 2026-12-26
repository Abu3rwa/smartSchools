import { useState } from "react";

const SHOWN = 4;

/** Skills students need now, with nothing to practise yet. */
const MissingSkills = ({ skills, onAdd, t }) => {
  const [all, setAll] = useState(false);
  if (!skills?.length) return null;
  return (
    <section className="spt-card" aria-labelledby="spt-missing">
      <h2 id="spt-missing">{t("teach.missing")}</h2>
      <ul className="spt-list">
        {(all ? skills : skills.slice(0, SHOWN)).map((skill) => (
          <li key={skill._id}>
            <div>
              <div className="spt-strong" dir="auto">{t("teach.missingLine", { count: skill.students, name: skill.name })}</div>
              <div className="spt-muted">{t("teach.missingNone")}</div>
            </div>
            <button type="button" className="spt-button" aria-label={t("teach.addFor", { name: skill.name })} onClick={() => onAdd(skill)}>{t("teach.add")}</button>
          </li>
        ))}
      </ul>
      {!all && skills.length > SHOWN ? (
        <button type="button" className="spt-text-button" onClick={() => setAll(true)}>{t("teach.showAll")}</button>
      ) : null}
    </section>
  );
};

export default MissingSkills;
