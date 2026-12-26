import { Link } from "react-router-dom";
import { Trans } from "react-i18next";
import { goalPercent } from "../utils/todayView";

/** The questions the whole class answered this week, and the way to the leaderboard. */
const ClassGoal = ({ goal, leaderboard, t }) => (
  <section className="skp-goal" aria-labelledby="skp-goal">
    <h2 id="skp-goal">{t(goal ? "goal.title" : "goal.board")}</h2>
    {goal ? (
      <>
        <p>
          <Trans t={t} i18nKey="goal.week" values={goal} components={{ b: <strong /> }} />
          {goal.answered >= goal.goal ? ` ${t("goal.reached")}` : null}
        </p>
        <div
          className="skp-goal__bar"
          role="progressbar"
          aria-label={t("goal.short", goal)}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={goalPercent(goal)}
        >
          <span style={{ inlineSize: `${goalPercent(goal)}%` }} />
        </div>
      </>
    ) : null}
    {leaderboard ? <Link className="skp-outline" to="/portal/skillpath/leaderboard">{t("leaderboardLink")}</Link> : null}
  </section>
);

export default ClassGoal;
