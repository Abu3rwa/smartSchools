import { firstSkills, joinParts } from "../utils/todayView";
import { StatusPill } from "./statusLook";

const Island = ({ status, boat }) => (
  <svg viewBox="0 0 280 112" aria-hidden="true">
    <path d="M4 100h40M232 104h44M22 86h20" stroke="#8ed3dd" strokeWidth="4" strokeLinecap="round" />
    <ellipse cx="150" cy="96" rx="74" ry="14" fill="#f8d98c" />
    <path d="M92 94c8-46 108-50 116 0z" fill="#8cc6a0" />
    {/* The flag goes up as the skill grows. */}
    <path d={status === "almost" ? "M154 62V18" : "M154 66V34"} stroke="#5c3a21" strokeWidth="5" strokeLinecap="round" />
    {status === "almost" ? <path d="M156 18l36 12-36 13z" fill="#f5b921" /> : <path d="M156 34l32 10-32 12z" fill="#d9503a" />}
    {boat ? (
      <g transform="translate(34 48) scale(.38)">
        <path d="M0 112h92l-14 24H16z" fill="#0e5a72" /><path d="M44 0v110" stroke="#5c3a21" strokeWidth="6" />
        <path d="M50 6c34 26 46 60 44 96H50z" fill="#d9eef1" /><path d="M38 18C16 42 6 72 4 102h34z" fill="#ffe08a" />
      </g>
    ) : null}
  </svg>
);

/** The skills a student needs most now. */
const PractiseFirst = ({ skills, busy, onPractise, t, language }) => {
  const shown = firstSkills(skills);
  if (shown.length === 0) return null;
  const waiting = (skill) => {
    const parts = [
      skill.fresh > 0 ? t("skills.fresh", { count: skill.fresh }) : "",
      skill.again > 0 ? t("today.again", { count: skill.again }) : ""
    ].filter(Boolean);
    return parts.length > 0 ? joinParts(parts, language) : t("skills.allRight");
  };
  return (
    <section aria-labelledby="skp-first">
      <h2 id="skp-first">{t("skills.first")}</h2>
      <p className="skp-muted">{t("skills.firstHelp")}</p>
      <ul className="skp-cards">
        {shown.map((skill, index) => (
          <li key={skill._id} className="skp-card">
            <Island status={skill.status} boat={index === 0} />
            <StatusPill status={skill.status} t={t} />
            <div className="skp-card__words">
              <h3 dir="auto">{skill.name}</h3>
              <p className="skp-muted">{waiting(skill)}</p>
            </div>
            <button type="button" className="skp-go" disabled={busy} aria-label={t("skills.practiseLabel", { name: skill.name })} onClick={() => onPractise(skill)}>
              {t("skills.practise")}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
};

export default PractiseFirst;
