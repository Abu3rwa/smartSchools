import Flags from "./Flags";

const Island = ({ raised, started, boat }) => (
  <svg viewBox="0 0 200 150" aria-hidden="true">
    {boat ? (
      <g transform="translate(2 72) scale(.4)">
        <path d="M0 112h92l-14 24H16z" fill="#d9503a" /><path d="M44 0v110" stroke="#5c3a21" strokeWidth="6" />
        <path d="M50 6c34 26 46 60 44 96H50z" fill="#ffffff" /><path d="M38 18C16 42 6 72 4 102h34z" fill="#ffe08a" />
      </g>
    ) : null}
    <ellipse cx="100" cy="128" rx="66" ry="18" fill="#f8d98c" />
    <path d="M46 126c8-46 98-50 108 0z" fill={started ? "#57ad74" : "#8cc6a0"} />
    {started ? <path d={raised ? "M104 92V22" : "M104 92V58"} stroke="#5c3a21" strokeWidth="5" strokeLinecap="round" /> : null}
    {raised ? <path d="M106 22l42 14-42 16z" fill="#d9503a" /> : null}
  </svg>
);

/**
 * The path of skills. Wide screens show islands on the sea, phones show a
 * list; both are the same buttons.
 */
const SkillIslands = ({ skills, onPractise, starting, t }) => {
  // The boat waits at the first skill that is not strong yet.
  const nextUp = skills.findIndex((skill) => skill.flags < 3);
  return (
    <ul className="skp-islands">
      {skills.map((skill, index) => (
        <li key={skill._id}>
          <button
            type="button"
            className="skp-island"
            disabled={Boolean(starting)}
            aria-label={t(skill.practiseMore ? "path.practiseMore" : "path.practise", { name: skill.name, word: t(`words.${skill.word}`) })}
            onClick={() => onPractise(skill)}
          >
            <span className="skp-island__scene">
              <Island raised={skill.flags >= 2} started={skill.flags >= 1} boat={index === nextUp} />
            </span>
            <span className="skp-island__name" dir="auto">{skill.name}</span>
            {skill.practiseMore ? <span className="skp-island__more">{t("path.more")}</span> : null}
            <span className="skp-island__word">
              <Flags count={skill.flags} />
              {t(`words.${skill.word}`)}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
};

export default SkillIslands;
