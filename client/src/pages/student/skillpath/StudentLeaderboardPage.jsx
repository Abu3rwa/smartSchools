import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useFeatureNamespaces } from "../../../i18n/useFeatureNamespaces";
import skillpathService from "../../../services/skillpathService";
import SeasideScene from "../../../components/student/SeasideScene";
import { skillpathError } from "../../skillpath/utils/skillpathErrors";
import ClassGoal from "./components/ClassGoal";
import MyPoints from "./components/MyPoints";
import PointRules from "./components/PointRules";
import RaceList from "./components/RaceList";
import WeekDays from "./components/WeekDays";
import { nextStepText, raceTitle, rewardDay } from "./utils/raceView";
import "../../../components/student/studentPortal.css";
import "./skillpathStudent.css";
import "./studentLeaderboard.css";

const HOME = "/portal/skillpath";
// Coming back to the tab asks for the race again, but not more often than this.
const FRESH_MS = 60000;

// Keeps "5-Z" in its own order inside an Arabic sentence.
const isolated = (text) => `\u2066${text}\u2069`;

/** The seaside with the white card on it, whatever the card says. */
const Banner = ({ children }) => (
  <section className="sp-hero lb-hero">
    <SeasideScene />
    <div className="sp-hero-body"><div className="lb-card">{children}</div></div>
  </section>
);

const StudentLeaderboardPage = () => {
  const { t, i18n } = useFeatureNamespaces(["skillpath"]);
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState("");
  const loadedAt = useRef(0);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      setData(await skillpathService.getMyRace());
      loadedAt.current = Date.now();
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    load();
    const onVisible = () => {
      if (document.visibilityState === "visible" && loadedAt.current && Date.now() - loadedAt.current > FRESH_MS) load();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [load]);

  // Opens the same practice as the SkillPath page's own Start button.
  const practise = async () => {
    setStarting(true);
    setStartError("");
    try {
      const { subjects } = await skillpathService.getToday();
      if (subjects.length === 0) {
        setData((shown) => ({ ...shown, canPractice: false }));
        setStarting(false);
        return;
      }
      const { session } = await skillpathService.startToday({ subjectId: subjects[0]._id });
      navigate(`/portal/skillpath/play/${session._id}`);
    } catch (failure) {
      setStartError(skillpathError(t, i18n, failure, "errors.start"));
      setStarting(false);
    }
  };

  const page = (children) => (
    <div className="sp-page sp-headings skp-home lb-page" dir={i18n.dir()}>{children}</div>
  );
  const back = <Link className="lb-back" to={HOME}>{t("race.back")}</Link>;

  if (!data) {
    return page(
      <Banner>
        {failed ? (
          <>
            <p className="lb-next" role="alert">{t("race.error")}</p>
            <div className="lb-actions">
              <button type="button" className="sp-button lb-go" onClick={load}>{t("common.retry")}</button>
              {back}
            </div>
          </>
        ) : (
          <>
            <p className="lb-next" role="status">{t("race.loading")}</p>
            <div className="lb-waiting" aria-hidden="true"><span /><span /><span /></div>
          </>
        )}
      </Banner>
    );
  }

  if (!data.available) {
    const noClass = data.reason === "no_class";
    return page(
      <Banner>
        <h1>{t(noClass ? "race.noClassTitle" : "race.offTitle")}</h1>
        <p className="lb-next">{t(noClass ? "race.noClass" : "race.off")}</p>
        <div className="lb-actions">{back}</div>
      </Banner>
    );
  }

  const { reward } = data;
  const nameOf = (subject) => (i18n.language?.startsWith("ar") && subject.nameAr ? subject.nameAr : subject.name);
  return page(
    <>
      <Banner>
        <p className="lb-class">{t("race.className", { name: isolated(data.className) })}</p>
        <h1>{raceTitle(data.place, t)}</h1>
        <p className="lb-next">{nextStepText(data.next, t)}</p>
        {data.canPractice ? null : <p className="lb-none">{t("race.noQuestions")}</p>}
        <div className="lb-actions">
          {data.canPractice ? (
            <button type="button" className="sp-button lb-go" disabled={starting} onClick={practise}>{t("race.practice")}</button>
          ) : null}
          {back}
        </div>
        {startError ? <p className="skp-error" role="alert">{startError}</p> : null}
        <WeekDays week={data.week} t={t} />
      </Banner>

      {reward ? (
        <section className="lb-reward" aria-label={t("race.teacher")}>
          <svg width="34" height="40" viewBox="0 0 34 40" aria-hidden="true">
            <path d="M8 22l-4 17 9-5 4 5 4-5 9 5-4-17z" fill="#c4452f" /><circle cx="17" cy="15" r="15" fill="#e8604a" />
            <path d="M17 5l3.2 6.4 7 1-5 5 1.2 7-6.400-3.300-6.400 3.300 1.200-7-5-5 7-1z" fill="#ffffff" />
          </svg>
          <p>
            <strong>{t("race.teacherNote")}</strong>{" "}
            <bdi>{reward.note}</bdi>{" "}
            <span className="lb-reward__date">{t("race.rewardDate", { date: rewardDay(reward.givenAt, i18n.language) })}</span>
          </p>
        </section>
      ) : null}

      <div className="lb-body">
        <section className="lb-main" aria-labelledby="lb-race">
          <h2 id="lb-race">{t("race.raceTitle")}</h2>
          <p className="lb-help">{t("race.raceHelp")}</p>
          <RaceList rows={data.rows} t={t} />
        </section>
        <MyPoints points={data.points} nameOf={nameOf} t={t} />
        {data.classGoal ? <ClassGoal goal={data.classGoal} t={t} /> : null}
      </div>

      <PointRules rules={data.rules} t={t} />
    </>
  );
};

export default StudentLeaderboardPage;
