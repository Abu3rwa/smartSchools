import { useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { Trans } from "react-i18next";
import Flags from "./Flags";

const Island = () => (
  <svg viewBox="0 0 390 270" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
    <circle cx="306" cy="74" r="50" fill="#fff6d6" /><circle cx="306" cy="74" r="32" fill="#ffd25e" />
    <rect x="-800" y="176" width="2000" height="94" fill="#1787a3" />
    <g stroke="#a8e3e8" strokeWidth="4" strokeLinecap="round"><path d="M24 210h40M306 204h44M330 240h36M44 248h30" /></g>
    <ellipse cx="195" cy="216" rx="120" ry="28" fill="#f8d98c" /><path d="M100 212c14-74 176-80 190 0z" fill="#57ad74" />
    <path d="M198 158V44" stroke="#5c3a21" strokeWidth="7" strokeLinecap="round" /><path d="M202 44l82 28-82 30z" fill="#d9503a" />
  </svg>
);

const SkillGrowth = ({ skill, t }) => (
  <div className="skp-growth">
    <p className="skp-growth__name" dir="auto">{skill.name}</p>
    <Flags count={skill.flags} />
    <p>
      <Trans
        t={t}
        i18nKey={skill.grew ? "done.grew" : "done.same"}
        values={{ from: t(`words.${skill.from}`), to: t(`words.${skill.to}`) }}
        components={{ b: <strong /> }}
      />
    </p>
  </div>
);

/** What the student did. Points and badges keep counting, but not here. */
const PracticeDone = ({ daily, data, onMore, startingMore, t }) => {
  const heading = useRef(null);
  useEffect(() => { heading.current?.focus(); }, []);

  const right = daily ? data.rightFirstTime : data.summary?.correct ?? 0;
  const total = daily ? data.total : data.summary?.total ?? 0;
  const grown = (data.skills || []).filter((skill) => skill.grew);
  const shown = grown.length > 0 ? grown.slice(0, 3) : (data.skills || []).slice(0, 1);
  const week = daily ? data.week : null;

  let result = t("done.plain", { right, total });
  if (daily) result = right === total ? t("done.resultAll", { total }) : t("done.result", { right, total });

  return (
    <div className="skp-done">
      <div className="skp-done__scene"><Island /></div>
      <div className="skp-done__body">
        <h1 ref={heading} tabIndex={-1}>{t("done.title")}</h1>
        <p className="skp-muted">{result}</p>
        {daily ? null : <p>{t("done.handedIn")}</p>}
        {shown.map((skill) => <SkillGrowth key={skill._id} skill={skill} t={t} />)}
        {week ? (
          <p>
            <strong>{t("done.days", { count: week.days })}</strong>{" "}
            {week.days >= week.goal ? t("done.goalMet") : t("done.daysLeft", { count: week.goal - week.days })}
          </p>
        ) : null}
        <div className="skp-done__actions">
          <Link className="skp-big" to="/portal/skillpath">{t("done.finish")}</Link>
          {onMore ? (
            <button type="button" className="skp-quiet" onClick={onMore} disabled={startingMore}>
              {t("done.more")}
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
};

export default PracticeDone;
