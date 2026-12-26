import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import MarkedText from "../../../components/student/question/MarkedText";
import { plainText } from "../../../components/student/question/markedText";
import { useFeatureNamespaces } from "../../../i18n/useFeatureNamespaces";
import skillpathService from "../../../services/skillpathService";
import { skillpathError } from "../../skillpath/utils/skillpathErrors";
import { FilterChips, StatusIcon, StatusPill } from "./components/statusLook";
import { doneOf, QUESTION_STATES, questionsOf } from "./utils/todayView";
import "../../../components/student/studentPortal.css";
import "./skillpathStudent.css";

/** Every question a student can practise, one skill at a time. */
const StudentQuestionsPage = () => {
  const { t, i18n } = useFeatureNamespaces(["skillpath"]);
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const subjectParam = params.get("subject") || "";
  const [data, setData] = useState(null);
  const [show, setShow] = useState("all");
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState("");
  const chosenHeading = useRef(null);

  const load = useCallback(async () => {
    setError("");
    try {
      setData(await skillpathService.getStudentQuestions(subjectParam ? { subjectId: subjectParam } : {}));
    } catch (failure) {
      setError(skillpathError(t, i18n, failure, "errors.loadQuestions"));
    }
  }, [subjectParam, t, i18n]);

  useEffect(() => { load(); }, [load]);

  const start = async (request) => {
    setStarting(true);
    setError("");
    try {
      const { session } = await skillpathService.startToday({ subjectId: data.subjectId, ...request });
      navigate(`/portal/skillpath/play/${session._id}`);
    } catch (failure) {
      setError(skillpathError(t, i18n, failure, "errors.start"));
      setStarting(false);
    }
  };

  const direction = i18n.dir();
  const back = <Link className="skp-link" to="/portal/skillpath">{t("list.back")}</Link>;
  const skill = data?.skills.find((row) => row._id === params.get("skill")) || data?.skills[0] || null;

  if (!skill) {
    return (
      <div className="sp-page sp-headings skp-home" dir={direction}>
        <div className="skp-home__body">
          {back}
          <h1>{t("list.title")}</h1>
          {error ? (
            <>
              <p className="skp-error" role="alert">{error}</p>
              <button type="button" className="skp-go" onClick={load}>{t("common.retry")}</button>
            </>
          ) : <p role="status">{t(data ? "today.none" : "common.loading")}</p>}
        </div>
      </div>
    );
  }

  const choose = (skillId) => {
    setShow("all");
    setParams({ subject: data.subjectId, skill: skillId }, { replace: true });
    // On a phone the questions are under the list of skills.
    window.requestAnimationFrame(() => {
      const heading = chosenHeading.current;
      if (heading && heading.getBoundingClientRect().top > window.innerHeight * 0.8) heading.scrollIntoView({ block: "start" });
    });
  };
  const nameOf = (row) => (i18n.language?.startsWith("ar") && row.nameAr ? row.nameAr : row.name);
  const mine = questionsOf(data.questions, skill._id);
  const countOf = (state) => mine.filter((question) => question.state === state).length;
  const rows = mine.filter((question) => show === "all" || question.state === show);
  const done = doneOf(skill);

  return (
    <div className="sp-page sp-headings skp-home skp-list" dir={direction}>
      <div className="skp-list__skills">
        {back}
        <h1>{t("list.title")}</h1>
        {data.subjects.length > 1 ? (
          <div className="skp-subjects" role="group" aria-label={t("today.subject")}>
            {data.subjects.map((row) => (
              <button key={row._id} type="button" aria-pressed={row._id === data.subjectId} onClick={() => { setShow("all"); setParams({ subject: row._id }, { replace: true }); }}>
                <span dir="auto">{nameOf(row)}</span>
              </button>
            ))}
          </div>
        ) : null}
        <div className="skp-picks" role="group" aria-label={t("list.choose")}>
          {data.skills.map((row) => (
            <button key={row._id} type="button" className="skp-pick" aria-pressed={row._id === skill._id} onClick={() => choose(row._id)}>
              <StatusIcon status={row.status} size={28} />
              <span>
                <strong dir="auto">{row.name}</strong>
                <span>{t("list.line", { word: t(`status.${row.status}`), questions: t("questions", { count: row.questions }) })}</span>
              </span>
            </button>
          ))}
        </div>
      </div>

      <div className="skp-list__questions">
        <div className="skp-list__head">
          <div>
            <StatusPill status={skill.status} t={t} />
            <h2 ref={chosenHeading} dir="auto">{skill.name}</h2>
            <p className="skp-muted">{done > 0 ? t("list.score", { right: skill.right, done }) : t("list.notTried")}</p>
          </div>
          <button type="button" className="skp-go" disabled={starting} onClick={() => start({ standardId: skill._id })}>{t("list.practise")}</button>
        </div>
        {error ? <p className="skp-error" role="alert">{error}</p> : null}
        <div className="skp-blocks" aria-hidden="true">
          {["right", "again", "new"].map((state) => (countOf(state) > 0 ? <span key={state} className={`is-${state}`} style={{ flexGrow: countOf(state) }} /> : null))}
        </div>
        <FilterChips
          label={t("list.show")}
          choices={[
            { key: "all", word: t("status.all"), count: mine.length },
            ...QUESTION_STATES.map((state) => ({ key: state, word: t(`list.state.${state}`), count: countOf(state) }))
          ]}
          chosen={show}
          onChoose={setShow}
        />
        <ul className="skp-asks">
          {rows.map((question) => {
            const action = t(question.state === "again" ? "list.state.again" : "list.answer");
            return (
              <li key={question.key}>
                <StatusIcon status={question.state} size={26} />
                <p dir="auto"><MarkedText>{question.prompt}</MarkedText></p>
                {question.state === "right" ? <span className="skp-asks__right">{t("list.state.right")}</span> : (
                  <button type="button" className="skp-outline" disabled={starting} aria-label={`${action}: ${plainText(question.prompt)}`} onClick={() => start({ questionKey: question.key })}>{action}</button>
                )}
              </li>
            );
          })}
        </ul>
        {rows.length === 0 ? <p className="skp-none">{t("list.none")}</p> : null}
      </div>
    </div>
  );
};

export default StudentQuestionsPage;
