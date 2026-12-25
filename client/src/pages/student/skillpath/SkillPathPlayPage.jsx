import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useFeatureNamespaces } from "../../../i18n/useFeatureNamespaces";
import skillpathService from "../../../services/skillpathService";
import { skillpathError } from "../../skillpath/utils/skillpathErrors";
import AnswerField from "./components/AnswerField";
import PracticeDone from "./components/PracticeDone";
import { answerIsReady, emptyAnswer, encodeAnswer, expectedTextFor, normalizeWireType } from "./utils/skillpathResponses";
import {
  allAnswered,
  currentOf,
  isLastQuestion,
  isQuestionOver,
  nextQuestion,
  openRun,
  progressPercent,
  readAnswer,
  resultOf,
  tryNumberOf,
  withResult
} from "./utils/practiceRun";
import "../../../components/student/studentPortal.css";
import "./skillpathStudent.css";

const newId = () => (globalThis.crypto?.randomUUID?.()
  || `try-${Date.now()}-${Math.random().toString(16).slice(2)}`).slice(0, 60);

const hasOneChoice = (item) => ["multiple_choice", "true_false"].includes(normalizeWireType(item.type));

const Feedback = ({ run, item, t }) => {
  const result = resultOf(run);
  if (!result) return null;
  if (result.result === "again") {
    return (
      <div className="skp-feedback">
        <p className="skp-feedback__title">{t("play.tryAgain")}</p>
        <p dir="auto">{result.hint || t("play.tryAgainHelp")}</p>
      </div>
    );
  }
  const right = result.result === "right";
  let title = t("play.notYet");
  if (right) title = !run.daily ? t("play.right") : t(result.firstTry ? "play.rightFirst" : "play.gotIt");
  let expected = expectedTextFor(item, result.expected);
  if (normalizeWireType(item.type) === "true_false" && expected) expected = t(expected === "true" ? "play.true" : "play.false");
  return (
    <div className="skp-feedback">
      <p className="skp-feedback__title">{title}</p>
      {!right && expected ? <p dir="auto">{t("play.answerIs", { answer: expected })}</p> : null}
      {result.explanation ? <p dir="auto">{result.explanation}</p> : null}
      {!run.showsAnswers ? <p>{t("play.saved")}</p> : null}
      {run.daily && !right ? <p>{t("play.backSoon")}</p> : null}
    </div>
  );
};

const SkillPathPlayPage = () => {
  const { sessionId } = useParams();
  // Each practice starts with its own empty state.
  return <Practice key={sessionId} sessionId={sessionId} />;
};

const Practice = ({ sessionId }) => {
  const { t, i18n } = useFeatureNamespaces(["skillpath"]);
  const navigate = useNavigate();
  const [run, setRun] = useState(null);
  const [answer, setAnswer] = useState("");
  const [missed, setMissed] = useState([]);
  const [done, setDone] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const sentIds = useRef({});
  const heading = useRef(null);

  const finish = useCallback(async () => {
    setBusy(true);
    setError("");
    try {
      setDone(await skillpathService.completeSession(sessionId));
    } catch (failure) {
      setError(skillpathError(t, i18n, failure, "errors.complete"));
    } finally {
      setBusy(false);
    }
  }, [sessionId, t, i18n]);

  const load = useCallback(async () => {
    setError("");
    try {
      const { session } = await skillpathService.getSession(sessionId);
      const opened = openRun(session);
      setRun(opened);
      setAnswer(emptyAnswer(currentOf(opened)));
      setMissed([]);
      if (session.status === "completed" || (opened.items.length > 0 && allAnswered(opened))) await finish();
    } catch (failure) {
      setError(skillpathError(t, i18n, failure, "errors.loadPlay"));
    }
  }, [sessionId, finish, t, i18n]);

  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    load();
  }, [load]);

  const item = run ? currentOf(run) : null;
  const over = run ? isQuestionOver(run) : false;

  const check = async () => {
    if (busy || !answerIsReady(item, answer)) return;
    const itemId = item.externalId;
    const tryNumber = tryNumberOf(run);
    // The same try keeps its id, so sending it twice never counts twice.
    const sentKey = `${itemId}:${tryNumber}`;
    sentIds.current[sentKey] ||= newId();
    setBusy(true);
    setError("");
    try {
      const data = await skillpathService.answerSession(sessionId, {
        itemId,
        response: encodeAnswer(item, answer),
        submissionId: sentIds.current[sentKey],
        tryNumber
      });
      const result = readAnswer(run, data);
      setRun((now) => withResult(now, { ...result, itemId }));
      if (result.result !== "right" && hasOneChoice(item)) {
        setMissed((before) => [...before, answer]);
        setAnswer("");
      }
    } catch (failure) {
      if (failure?.response?.status === 409) await load();
      else setError(skillpathError(t, i18n, failure, "errors.saveAnswer"));
    } finally {
      setBusy(false);
    }
  };

  const goOn = () => {
    if (allAnswered(run)) {
      finish();
      return;
    }
    const next = nextQuestion(run);
    setRun(next);
    setAnswer(emptyAnswer(currentOf(next)));
    setMissed([]);
    window.scrollTo?.({ top: 0 });
    window.requestAnimationFrame(() => heading.current?.focus());
  };

  const practiseMore = async () => {
    setBusy(true);
    try {
      const { session } = await skillpathService.startToday({ subjectId: done.subjectId });
      navigate(`/portal/skillpath/play/${session._id}`);
    } catch (failure) {
      setError(skillpathError(t, i18n, failure, "errors.start"));
      setBusy(false);
    }
  };

  const alert = error ? <p className="skp-error" role="alert">{error}</p> : null;

  if (done) {
    return (
      <div className="sp-page sp-headings skp-play" dir={i18n.dir()}>
        {alert}
        <PracticeDone daily={run?.daily} data={done} onMore={run?.daily ? practiseMore : null} startingMore={busy} t={t} />
      </div>
    );
  }

  if (!run || !item) {
    const waiting = !error && (!run || busy);
    return (
      <div className="sp-page sp-headings skp-play" dir={i18n.dir()}>
        <div className="skp-play__main">
          {alert}
          {waiting ? <p role="status">{t("common.loading")}</p> : null}
          {run && run.items.length === 0 ? <p>{t("play.empty")}</p> : null}
          {error ? (
            <button type="button" className="skp-big" onClick={run?.items.length ? finish : load}>{t("common.retry")}</button>
          ) : null}
          <Link className="skp-quiet" to="/portal/skillpath">{t("common.back")}</Link>
        </div>
      </div>
    );
  }

  const result = resultOf(run);
  const mood = result?.result || "";
  const place = t("play.count", { current: run.index + 1, total: run.items.length });
  const ready = over || answerIsReady(item, answer);
  let label = t("play.check");
  if (over) label = !isLastQuestion(run) ? t("play.next") : t(run.daily ? "play.last" : "play.finish");

  return (
    <form
      className="sp-page sp-headings skp-play"
      dir={i18n.dir()}
      onSubmit={(event) => {
        event.preventDefault();
        if (over) goOn();
        else check();
      }}
    >
      <header className="skp-play__top">
        <div>
          <Link className="skp-stop" to="/portal/skillpath">{t("play.stop")}</Link>
          <span>{place}</span>
        </div>
        <div
          className="skp-track"
          role="progressbar"
          aria-label={place}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progressPercent(run)}
        >
          <span style={{ inlineSize: `${progressPercent(run)}%` }} />
        </div>
      </header>

      <div className="skp-play__main">
        {item.skillName ? <p className="skp-play__skill" dir="auto">{item.skillName}</p> : null}
        {item.passage ? (
          <section className="skp-passage" aria-label={t("play.passage")} dir="auto">{item.passage}</section>
        ) : null}
        <h1 ref={heading} tabIndex={-1} dir="auto">{item.prompt}</h1>
        <AnswerField
          key={item.externalId}
          item={item}
          answer={answer}
          onChange={setAnswer}
          locked={over || busy}
          missed={missed}
          rightId={over && hasOneChoice(item) ? result.expected || "" : ""}
          t={t}
        />
      </div>

      <footer className={`skp-play__foot${mood ? ` is-${mood}` : ""}`}>
        <div aria-live="polite">
          <Feedback run={run} item={item} t={t} />
        </div>
        {alert}
        <button type="submit" className="skp-big" disabled={!ready || busy}>{label}</button>
      </footer>
    </form>
  );
};

export default SkillPathPlayPage;
