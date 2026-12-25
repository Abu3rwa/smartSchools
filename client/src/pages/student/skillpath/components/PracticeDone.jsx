import { useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { Trans } from "react-i18next";
import FeedbackCard from "../../../../components/student/question/FeedbackCard";
import { IslandScene } from "../../../../components/student/question/Scenes";
import Flags from "./Flags";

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

/** What the student did. The points are the ones the race page counts. */
const PracticeDone = ({ daily, data, last, onMore, startingMore, t }) => {
  const heading = useRef(null);
  useEffect(() => { heading.current?.focus(); }, []);

  const right = daily ? data.rightFirstTime : data.summary?.correct ?? 0;
  const total = daily ? data.total : data.summary?.total ?? 0;
  const grown = (data.skills || []).filter((skill) => skill.grew);
  const shown = grown.length > 0 ? grown.slice(0, 3) : (data.skills || []).slice(0, 1);
  const week = daily ? data.week : null;

  const points = Number(daily ? data.points : data.summary?.xpEarned) || 0;

  let result = t("done.plain", { right, total });
  if (daily) result = right === total ? t("done.resultAll", { total }) : t("done.result", { right, total });

  return (
    <div className="skp-done">
      <div className="skp-done__scene"><IslandScene /></div>
      <div className="skp-done__body">
        <FeedbackCard card={last?.card} look={last?.look} />
        <h1 ref={heading} tabIndex={-1}>{t("done.title")}</h1>
        <p className="skp-muted">{result}</p>
        {daily ? null : <p>{t("done.handedIn")}</p>}
        {points > 0 ? <p className="skp-points"><strong>{t("done.points", { count: points })}</strong></p> : null}
        {shown.map((skill) => <SkillGrowth key={skill._id} skill={skill} t={t} />)}
        {week ? (
          <p>
            <strong>{t("done.days", { count: week.days })}</strong>{" "}
            {week.days >= week.goal ? t("done.goalMet") : t("done.daysLeft", { count: week.goal - week.days })}
          </p>
        ) : null}
        <div className="skp-done__actions">
          <Link className="skp-big" to="/portal/skillpath">{t("done.finish")}</Link>
          {data.leaderboard ? <Link className="skp-quiet" to="/portal/skillpath/leaderboard">{t("done.race")}</Link> : null}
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
