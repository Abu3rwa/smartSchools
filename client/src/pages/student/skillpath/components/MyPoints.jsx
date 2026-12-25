import { subjectBars } from "../utils/raceView";

const MyPoints = ({ points, nameOf, t }) => (
  <section className="lb-mine" aria-labelledby="lb-mine">
    <div>
      <h2 id="lb-mine">{t("race.mineTitle")}</h2>
      <p>{points.total > 0 ? t("race.total", { count: points.total }) : t("race.totalNone")}</p>
    </div>
    {points.subjects.length > 0 ? (
      <ul>
        {subjectBars(points.subjects).map((subject) => (
          <li key={subject.name || "other"}>
            <span className="lb-mine__subject">
              <bdi>{nameOf(subject) || t("race.otherSubject")}</bdi>
              <span>{subject.points}</span>
            </span>
            <span className="lb-mine__bar" aria-hidden="true"><span style={{ inlineSize: `${subject.percent}%` }} /></span>
          </li>
        ))}
      </ul>
    ) : null}
    <dl>
      <dt>{t("race.right")}</dt>
      <dd>{points.rightPercent === null ? t("race.rightNone") : `${points.rightPercent}%`}</dd>
      <dt>{t("race.weeks")}</dt>
      <dd>{points.weeksInARow}</dd>
    </dl>
  </section>
);

export default MyPoints;
