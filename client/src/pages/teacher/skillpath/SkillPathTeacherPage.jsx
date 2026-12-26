import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useSelector } from "react-redux";
import { selectUser } from "../../../store/slices/authSlice";
import { useFeatureNamespaces } from "../../../i18n/useFeatureNamespaces";
import skillpathService from "../../../services/skillpathService";
import { skillpathError } from "../../skillpath/utils/skillpathErrors";
import AddQuestions from "./components/AddQuestions";
import MissingSkills from "./components/MissingSkills";
import StandardsTable from "./components/StandardsTable";
import { classLabel, pickScope, readLast, rememberLast } from "./utils/teachingScope";
import "../../../styles/greenPages.css";
import "./skillpathTeacher.css";

const WAITING_SHOWN = 4;
const checkPath = (draftId) => `/portal/skillpath-studio/check/${draftId}`;

const SkillPathTeacherPage = () => {
  const { t, i18n } = useFeatureNamespaces(["skillpath"]);
  const navigate = useNavigate();
  const user = useSelector(selectUser);
  const isAdmin = ["admin", "super_admin"].includes(user?.role);
  const [params, setParams] = useSearchParams();
  const [classes, setClasses] = useState(null);
  const [home, setHome] = useState(null);
  const [missing, setMissing] = useState([]);
  const [skill, setSkill] = useState(null);
  const [allWaiting, setAllWaiting] = useState(false);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    skillpathService.getTeachingClasses()
      .then((data) => { if (current) setClasses(data.classes); })
      .catch((failure) => { if (current) setError(skillpathError(t, i18n, failure, "errors.loadTeach")); });
    return () => { current = false; };
  }, [attempt, t, i18n]);

  const wantedClass = params.get("class");
  const wantedSubject = params.get("subject");
  const scope = useMemo(
    () => pickScope(classes || [], { classId: wantedClass, subjectId: wantedSubject }, readLast()),
    [classes, wantedClass, wantedSubject]
  );
  const classId = scope?.classId;
  const subjectId = scope?.subjectId;

  const loadHome = useCallback(() => skillpathService.getTeacherHome({ classId, subjectId }), [classId, subjectId]);

  useEffect(() => {
    if (!classId || !subjectId) return undefined;
    let current = true;
    rememberLast({ classId, subjectId });
    setHome(null);
    setMissing([]);
    setSkill(null);
    setAllWaiting(false);
    setError("");
    loadHome()
      .then((data) => { if (current) setHome(data); })
      .catch((failure) => { if (current) setError(skillpathError(t, i18n, failure, "errors.loadTeach")); });
    // An extra: the page works the same without it.
    skillpathService.getMissingSkills({ classId, subjectId })
      .then((data) => { if (current) setMissing(data.skills); })
      .catch(() => {});
    return () => { current = false; };
  }, [classId, subjectId, loadHome, attempt, t, i18n]);

  const refresh = () => loadHome().then(setHome).catch(() => {});
  const nameOf = (row) => (i18n.language?.startsWith("ar") && row.nameAr ? row.nameAr : row.name);
  const classDoc = classes?.find((row) => row._id === classId);
  const noStandards = home?.standards.length === 0;

  return (
    <div className="spt-page" dir={i18n.dir()}>
      <header className="spt-top">
        <h1>{t("title")}</h1>
        <div className="spt-row">
          {classDoc ? (
            <>
              <label className="spt-pick">{t("teach.class")}
                <select className="spt-field" dir="auto" value={classId} onChange={(event) => setParams({ class: event.target.value, subject: subjectId })}>
                  {classes.map((row) => <option key={row._id} value={row._id}>{classLabel(row)}</option>)}
                </select>
              </label>
              <label className="spt-pick">{t("teach.subject")}
                <select className="spt-field" value={subjectId} onChange={(event) => setParams({ class: classId, subject: event.target.value })}>
                  {classDoc.subjects.map((row) => <option key={row._id} value={row._id}>{nameOf(row)}</option>)}
                </select>
              </label>
            </>
          ) : null}
          {home?.leaderboard ? <Link className="spt-link" to="/portal/skillpath-studio/board">{t("teach.board")}</Link> : null}
          {isAdmin ? <Link className="spt-link" to="/portal/skillpath-studio/school">{t("teach.school")}</Link> : null}
        </div>
      </header>

      {error ? (
        <div className="spt-row">
          <p className="spt-error" role="alert">{error}</p>
          <button type="button" className="spt-button" onClick={() => { setError(""); setAttempt((count) => count + 1); }}>{t("common.retry")}</button>
        </div>
      ) : null}
      {classes && !scope ? (
        <div className="spt-card"><p className="spt-strong">{t("teach.noClasses")}</p><p className="spt-muted">{t("teach.noClassesHelp")}</p></div>
      ) : null}
      {!classes && !error ? <p role="status">{t("common.loading")}</p> : null}

      {scope ? (
        <>
          {home?.waiting.length > 0 ? (
            <section className="spt-card" aria-labelledby="spt-waiting">
              <h2 id="spt-waiting">{t("teach.waiting")}</h2>
              <ul className="spt-list">
                {(allWaiting ? home.waiting : home.waiting.slice(0, WAITING_SHOWN)).map((draft) => (
                  <li key={draft._id}>
                    <div>
                      <div className="spt-strong" dir="auto">{draft.title}</div>
                      <div className="spt-muted">{t("teach.waitingLine", draft)}</div>
                    </div>
                    <Link className="spt-link" to={checkPath(draft._id)} aria-label={t("teach.reviewLabel", { title: draft.title })}>{t("teach.goOn")}</Link>
                  </li>
                ))}
              </ul>
              {!allWaiting && home.waiting.length > WAITING_SHOWN ? (
                <button type="button" className="spt-text-button" onClick={() => setAllWaiting(true)}>{t("teach.showAll")}</button>
              ) : null}
            </section>
          ) : null}
          <MissingSkills skills={missing} onAdd={(chosen) => setSkill({ ...chosen })} t={t} />
          <AddQuestions
            key={`${classId}:${subjectId}:${skill?._id || ""}`}
            scope={scope}
            skill={skill}
            disabled={!home || noStandards}
            onAdded={(draft, reopened) => navigate(checkPath(draft._id), { state: { reopened } })}
            t={t}
            i18n={i18n}
          />
          {home ? (
            <StandardsTable key={`${classId}:${subjectId}:table`} home={home} scope={scope} onChanged={refresh} t={t} i18n={i18n} />
          ) : null}
          {!home && !error ? <p role="status">{t("common.loading")}</p> : null}
        </>
      ) : null}
    </div>
  );
};

export default SkillPathTeacherPage;
