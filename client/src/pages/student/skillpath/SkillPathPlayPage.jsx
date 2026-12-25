import { useCallback, useEffect, useRef, useState } from "react";
import { useSelector } from "react-redux";
import { Link, useNavigate, useParams } from "react-router-dom";
import FeedbackCard from "../../../components/student/question/FeedbackCard";
import QuestionTop from "../../../components/student/question/QuestionTop";
import MarkedText from "../../../components/student/question/MarkedText";
import ReadingText from "../../../components/student/question/ReadingText";
import { useFeatureNamespaces } from "../../../i18n/useFeatureNamespaces";
import skillpathService from "../../../services/skillpathService";
import { selectUser } from "../../../store/slices/authSlice";
import { clearDraft, readDraft, writeDraft } from "../../../utils/answerDrafts";
import { skillpathError } from "../../skillpath/utils/skillpathErrors";
import AnswerField from "./components/AnswerField";
import PracticeDone from "./components/PracticeDone";
import { feedbackFor } from "./utils/practiceFeedback";
import { answerIsReady, emptyAnswer, encodeAnswer, normalizeWireType } from "./utils/skillpathResponses";
import {
  allAnswered,
  countAnswered,
  currentOf,
  nextQuestion,
  openRun,
  readAnswer,
  resultOf,
  tryNumberOf,
  withResult
} from "./utils/practiceRun";
import "../../../components/student/studentPortal.css";
import "../../../components/student/question/question.css";
import "./skillpathStudent.css";

const newId = () => (globalThis.crypto?.randomUUID?.()
  || `try-${Date.now()}-${Math.random().toString(16).slice(2)}`).slice(0, 60);

const hasOneChoice = (item) => ["multiple_choice", "true_false"].includes(normalizeWireType(item.type));

const SkillPathPlayPage = () => {
  const { sessionId } = useParams();
  // Each practice starts with its own empty state.
  return <Practice key={sessionId} sessionId={sessionId} />;
};

const Practice = ({ sessionId }) => {
  const { t, i18n } = useFeatureNamespaces(["skillpath", "studentPractice"]);
  const navigate = useNavigate();
  const user = useSelector(selectUser);
  const studentId = user?._id || user?.id || "";
  const [run, setRun] = useState(null);
  const [answer, setAnswer] = useState("");
  const [missed, setMissed] = useState([]);
  const [last, setLast] = useState(null);
  const [done, setDone] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const sentIds = useRef({});
  const heading = useRef(null);

  const draftOf = useCallback((item) => ({ studentId, attemptId: `${sessionId}:${item?.externalId}` }), [studentId, sessionId]);
  const show = useCallback((next) => {
    const item = currentOf(next);
    setRun(next);
    setAnswer(item ? readDraft(draftOf(item)) ?? emptyAnswer(item) : "");
    setMissed([]);
  }, [draftOf]);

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
      show(opened);
      if (session.status === "completed" || (opened.items.length > 0 && allAnswered(opened))) await finish();
    } catch (failure) {
      setError(skillpathError(t, i18n, failure, "errors.loadPlay"));
    }
  }, [sessionId, show, finish, t, i18n]);

  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    load();
  }, [load]);

  const item = run ? currentOf(run) : null;
  const isAllDone = Boolean(run) && run.items.length > 0 && allAnswered(run);

  const change = (value) => {
    setAnswer(value);
    writeDraft(draftOf(item), value);
  };

  // The answers close while one is checked, which drops the keyboard's place.
  const focusQuestion = () => window.requestAnimationFrame(() => heading.current?.focus({ preventScroll: true }));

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
      const saved = withResult(run, { ...result, itemId });
      if (result.result === "again") {
        setRun(saved);
        setLast(null);
        if (hasOneChoice(item)) {
          setMissed((before) => [...before, answer]);
          change("");
        }
        focusQuestion();
        return;
      }
      clearDraft(draftOf(item));
      setLast(feedbackFor({ run, item, result, answer, number: run.index + 1, t }));
      if (allAnswered(saved)) {
        // The last question stays on the screen until the finish page is ready.
        setRun(saved);
        await finish();
        return;
      }
      show(nextQuestion(saved));
      window.scrollTo?.({ top: 0 });
      focusQuestion();
    } catch (failure) {
      if (failure?.response?.status === 409) await load();
      else setError(skillpathError(t, i18n, failure, "errors.saveAnswer"));
    } finally {
      setBusy(false);
    }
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
      <div className="sp-page sp-headings sq skp-play" dir={i18n.dir()}>
        {alert}
        <PracticeDone daily={run?.daily} data={done} last={last} onMore={run?.daily ? practiseMore : null} startingMore={busy} t={t} />
      </div>
    );
  }

  if (!run || !item) {
    const waiting = !error && (!run || busy);
    return (
      <div className="sp-page sp-headings sq skp-play" dir={i18n.dir()}>
        <div className="sq-end is-quiz">
          {alert}
          {waiting ? <p role="status">{t("common.loading")}</p> : null}
          {run && run.items.length === 0 ? <p>{t("play.empty")}</p> : null}
          {error ? (
            <button type="button" className="sq-button" onClick={run?.items.length ? finish : load}>{t("common.retry")}</button>
          ) : null}
          <Link className="sq-link" to="/portal/skillpath">{t("common.back")}</Link>
        </div>
      </div>
    );
  }

  const again = !isAllDone && resultOf(run)?.result === "again" ? resultOf(run) : null;
  const type = normalizeWireType(item.type);
  let label = t(busy ? "studentPractice:question.checking" : "play.check");
  if (isAllDone && !busy) label = t("common.retry");

  return (
    <form
      className={`sp-page sp-headings sq skp-play${item.passage ? " has-text" : ""}`}
      dir={i18n.dir()}
      onSubmit={(event) => {
        event.preventDefault();
        if (isAllDone && !busy) finish();
        else check();
      }}
    >
      <QuestionTop stopTo="/portal/skillpath" number={run.index + 1} total={run.items.length} done={countAnswered(run)} />
      <FeedbackCard card={last?.card} look={last?.look} />
      <div className="sq-main">
        {item.passage ? <ReadingText key={item.passage} passage={{ text: item.passage }} /> : null}
        <section className="sq-question">
          {item.skillName ? <p className="sq-skill" dir="auto">{item.skillName}</p> : null}
          <h1 ref={heading} tabIndex={-1} dir="auto"><MarkedText>{item.prompt}</MarkedText></h1>
          <fieldset className="sq-answer" disabled={busy || isAllDone}>
            <AnswerField key={item.externalId} item={item} answer={answer} onChange={change} missed={missed} t={t} />
          </fieldset>
        </section>
      </div>
      <footer className={`sq-foot${again ? " is-again" : ""}`}>
        <div>
          <div aria-live="polite">
            {again ? (
              <>
                <p className="sq-foot__title">{t("play.tryAgain")}</p>
                <p dir="auto">{again.hint || t("play.tryAgainHelp")}</p>
              </>
            ) : null}
          </div>
          {!again && !error ? <p>{t(`studentPractice:question.help.${type === "fill_in_blank" ? "short_answer" : type}`, { button: t("play.check") })}</p> : null}
          {alert}
        </div>
        <button type="submit" className="sq-button" disabled={busy || (!isAllDone && !answerIsReady(item, answer))}>{label}</button>
      </footer>
    </form>
  );
};

export default SkillPathPlayPage;
