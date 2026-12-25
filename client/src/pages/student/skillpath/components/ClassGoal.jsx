import { goalPercent } from "../utils/todayView";

/** The questions the whole class answered this week. */
const ClassGoal = ({ goal, t }) => (
  <section className="skp-goal" aria-labelledby="skp-goal">
    <div>
      <h2 id="skp-goal">{t("goal.title")}</h2>
      <p>{t(goal.answered >= goal.goal ? "goal.met" : "goal.line", goal)}</p>
    </div>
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
  </section>
);

export default ClassGoal;
