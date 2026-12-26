import { useCallback, useEffect, useState } from "react";
import { Trans } from "react-i18next";
import { Link, useNavigate } from "react-router-dom";
import { useFeatureNamespaces } from "../../../i18n/useFeatureNamespaces";
import skillpathService from "../../../services/skillpathService";
import SeasideScene from "../../../components/student/SeasideScene";
import { skillpathError } from "../../skillpath/utils/skillpathErrors";
import ClassGoal from "./components/ClassGoal";
import AllSkills from "./components/AllSkills";
import HeroScene from "./components/HeroScene";
import PractiseFirst from "./components/PractiseFirst";
import WeekDays from "./components/WeekDays";
import { dueDay, joinParts, mixParts, openAssigned } from "./utils/todayView";
import "../../../components/student/studentPortal.css";
import "./skillpathStudent.css";

const TeacherWork = ({ work, busy, onStart, t, language }) => {
  const questions = t("questions", { count: work.questions || 0 });
  const day = dueDay(work.dueDate, language);
  const partly = work.answered > 0;
  const label = t(partly ? "teacher.goOn" : "teacher.go");
  return (
    <li className="skp-teacher">
      <div>
        <p className="skp-teacher__title" dir="auto">{t("teacher.title", { title: work.title })}</p>
        <p>
          {work.questions ? (day ? t("teacher.due", { questions, day }) : t("teacher.noDue", { questions })) : null}
          {partly && work.questions ? ` ${t("teacher.partly", { answered: work.answered, total: work.questions })}` : null}
        </p>
      </div>
      {work.assigned ? (
        <button type="button" className="skp-dark" disabled={busy} onClick={() => onStart(work)} aria-label={`${label}: ${work.title}`}>{label}</button>
      ) : (
        <Link className="skp-dark" to={`/portal/practice/${work._id}`} aria-label={`${label}: ${work.title}`}>{label}</Link>
      )}
    </li>
  );
};

const StudentSkillPathPage = () => {
  const { t, i18n } = useFeatureNamespaces(["skillpath"]);
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [assigned, setAssigned] = useState([]);
  const [subjectId, setSubjectId] = useState("");
  const [starting, setStarting] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setError("");
    // Older assigned work is extra: today's practice shows without it.
    skillpathService.getAssignedWork().then((home) => setAssigned(openAssigned(home))).catch(() => {});
    try {
      const today = await skillpathService.getToday();
      setData(today);
      setSubjectId(today.subjects[0]?._id || "");
    } catch (failure) {
      setError(skillpathError(t, i18n, failure, "errors.loadHome"));
    }
  }, [t, i18n]);

  useEffect(() => { load(); }, [load]);

  const open = async (key, request) => {
    setStarting(key);
    setError("");
    try {
      const { session } = await request();
      navigate(`/portal/skillpath/play/${session._id}`);
    } catch (failure) {
      setError(skillpathError(t, i18n, failure, "errors.start"));
      setStarting("");
    }
  };

  const direction = i18n.dir();
  if (!data) {
    return (
      <div className="sp-page sp-headings skp-home" dir={direction}>
        <div className="skp-home__body">
          {error ? (
            <>
              <p className="skp-error" role="alert">{error}</p>
              <button type="button" className="skp-big" onClick={load}>{t("common.retry")}</button>
            </>
          ) : <p role="status">{t("common.loading")}</p>}
        </div>
      </div>
    );
  }

  const subject = data.subjects.find((row) => row._id === subjectId) || null;
  const nameOf = (row) => (i18n.language?.startsWith("ar") && row.nameAr ? row.nameAr : row.name);
  const { week, classGoal } = data;
  const parts = mixParts(subject?.practice, t);
  const teacherWork = [...data.fromTeacher, ...assigned];
  let practiceLine = "";
  if (subject) {
    const questions = t("questions", { count: subject.practice.total });
    if (subject.openSession) practiceLine = t("today.openLine", subject.openSession);
    else if (parts.length > 1) practiceLine = t("today.mix", { questions, parts: joinParts(parts, i18n.language) });
    else practiceLine = t("today.simple", { questions });
    if (!subject.openSession && subject.practice.focus) {
      practiceLine = <Trans t={t} i18nKey="today.about" values={{ questions, skill: subject.practice.focus }} components={{ b: <strong dir="auto" /> }} />;
    }
  }
  const hasCard = Boolean(classGoal || data.leaderboard);
  const start = () => open("today", () => skillpathService.startToday({ subjectId }));

  return (
    <div className="sp-page sp-headings skp-home" dir={direction}>
      <section className="sp-hero skp-hero" aria-labelledby="skp-today">
        {hasCard ? <HeroScene /> : <SeasideScene />}
        <div className="sp-hero-body">
          <div className="skp-today">
            {data.student.firstName ? <p className="skp-today__hello" dir="auto">{t("today.hello", { name: data.student.firstName })}</p> : null}
            <h1 id="skp-today">{t("today.title")}</h1>
            {subject ? (
              <>
                {data.subjects.length > 1 ? (
                  <div className="skp-subjects" role="group" aria-label={t("today.subject")}>
                    {data.subjects.map((row) => (
                      <button key={row._id} type="button" aria-pressed={row._id === subjectId} onClick={() => setSubjectId(row._id)}>
                        <span dir="auto">{nameOf(row)}</span>
                      </button>
                    ))}
                  </div>
                ) : null}
                <p className="skp-today__line">
                  {practiceLine}
                </p>
              </>
            ) : (
              <>
                <p className="skp-today__line"><strong>{t("today.none")}</strong></p>
                <p className="skp-today__line">{t("today.noneHelp")}</p>
              </>
            )}
            <div className="skp-today__go">
              {subject ? (
                <button type="button" className="skp-big skp-big--start" disabled={Boolean(starting)} onClick={start}>
                  {t(subject.openSession ? "today.continue" : "today.start")}
                </button>
              ) : null}
              <WeekDays week={week} t={t} />
            </div>
          </div>
          {hasCard ? <ClassGoal goal={classGoal} leaderboard={data.leaderboard} t={t} /> : null}
        </div>
      </section>

      <div className="skp-home__body">
        {error ? <p className="skp-error" role="alert">{error}</p> : null}

        {teacherWork.length > 0 ? (
          <ul className="skp-teachers" aria-label={t("teacher.label")}>
            {teacherWork.map((work) => (
              <TeacherWork
                key={work._id}
                work={work}
                busy={Boolean(starting)}
                onStart={() => open(work._id, () => skillpathService.startAssigned(work._id))}
                t={t}
                language={i18n.language}
              />
            ))}
          </ul>
        ) : null}

        {subject?.skills.length > 0 ? (
          <>
            <PractiseFirst
              skills={subject.skills}
              busy={Boolean(starting)}
              onPractise={(skill) => open(skill._id, () => skillpathService.startToday({ subjectId, standardId: skill._id }))}
              t={t}
              language={i18n.language}
            />
            <AllSkills key={subjectId} skills={subject.skills} subjectId={subjectId} t={t} />
          </>
        ) : null}
      </div>
    </div>
  );
};

export default StudentSkillPathPage;
