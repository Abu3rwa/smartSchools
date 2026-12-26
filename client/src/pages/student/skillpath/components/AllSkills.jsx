import { useState } from "react";
import { Link } from "react-router-dom";
import { doneOf, questionsPath, statusChoices } from "../utils/todayView";
import { FilterChips, StatusIcon } from "./statusLook";

/** Every skill with questions, and how far the student is in each one. */
const AllSkills = ({ skills, subjectId, t }) => {
  const [show, setShow] = useState("all");
  const rows = skills.filter((skill) => show === "all" || skill.status === show);
  return (
    <section aria-labelledby="skp-all">
      <div className="skp-section-head">
        <h2 id="skp-all">{t("skills.all")}</h2>
        <Link className="skp-link" to={questionsPath({ subjectId })}>{t("skills.seeAll")}</Link>
      </div>
      <FilterChips label={t("skills.show")} choices={statusChoices(skills, t)} chosen={show} onChoose={setShow} />
      <ul className="skp-rows">
        {rows.map((skill) => {
          const done = doneOf(skill);
          return (
            <li key={skill._id} className="skp-row">
              <StatusIcon status={skill.status} size={34} />
              <div className="skp-row__name">
                <p dir="auto"><strong>{skill.name}</strong></p>
                <p className={`skp-word is-${skill.status}`}>{t(`status.${skill.status}`)}</p>
              </div>
              <div className="skp-row__done">
                <div className="skp-bar" aria-hidden="true"><span style={{ inlineSize: `${Math.round((done / skill.questions) * 100)}%` }} /></div>
                <p>
                  <span>{t("skills.done", { done, total: skill.questions })}</span>
                  {done > 0 ? <strong>{t("skills.right", { right: skill.right, done })}</strong> : null}
                </p>
              </div>
              <Link className="skp-link" to={questionsPath({ subjectId, skillId: skill._id })} aria-label={t("skills.seeLabel", { name: skill.name })}>{t("skills.see")}</Link>
            </li>
          );
        })}
      </ul>
      {rows.length === 0 ? <p className="skp-none">{t("skills.none")}</p> : null}
    </section>
  );
};

export default AllSkills;
