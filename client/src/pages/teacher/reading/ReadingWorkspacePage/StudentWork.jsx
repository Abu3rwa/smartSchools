import { memo, useMemo, useState } from "react";
import { HiArrowLeft, HiOutlineCheck, HiOutlinePencil, HiOutlineX } from "react-icons/hi";
import { useTranslation } from "react-i18next";
import {
  answerForQuestion,
  isObjectiveCorrect,
  objectiveAnswerLabel,
  scorePercent,
  studentFullName,
} from "../ReadingAssignmentsPage/resultsPresentation.js";
import { answerMarks } from "./workspaceModel.js";

const MARKS = { right: HiOutlineCheck, wrong: HiOutlineX, written: HiOutlinePencil };

function Mark({ type, size = 12 }) {
  const Icon = MARKS[type];
  return <span className={`rw-mark is-${type}`}><Icon size={size} aria-hidden="true" /></span>;
}

function Score({ student }) {
  const { t } = useTranslation(["reading"]);
  const percent = scorePercent(student.completed);
  if (percent === null) return <span className="rw-muted">—</span>;
  return (
    <strong className={percent >= 70 ? "rw-good" : "rw-low"}>
      {t("reading:assignments.scoreCell", {
        correct: student.completed.correctCount,
        total: student.completed.totalCount,
      })}
    </strong>
  );
}

const LevelCell = ({ level }) => {
  const { t } = useTranslation(["reading"]);
  const hasLevel = level !== null && level !== undefined && level !== "" && Number.isFinite(Number(level));
  return hasLevel
    ? <span>{t("reading:workspace.level", { level: Number(level) })}</span>
    : <span className="rw-muted">{t("reading:workspace.noLevelYet")}</span>;
};

const StudentRow = memo(function StudentRow({
  student, questions, thinking, gate, onView, formatDate, formatTime,
}) {
  const { t } = useTranslation(["reading"]);
  const marks = answerMarks(student, questions, thinking);
  const count = (type) => marks.filter((mark) => mark === type).length;
  const name = studentFullName(student);

  return (
    <tr>
      <th scope="row">
        {name}
        {!student.assigned && <span className="rw-sub">{t("reading:assignments.noLongerAssigned")}</span>}
        {gate && student.readingGate?.readFinishedAt && (
          <span className="rw-sub">
            {t("reading:assignments.finishedReadingAt", {
              time: formatTime(student.readingGate.readFinishedAt),
            })}
          </span>
        )}
      </th>
      <td><Score student={student} /></td>
      <td><LevelCell level={student.completed?.level} /></td>
      <td>
        {marks.length > 0 ? (
          <span
            className="rw-marks"
            role="img"
            aria-label={t("reading:workspace.marksLabel", {
              right: count("right"), wrong: count("wrong"), written: count("written"),
            })}
          >
            {marks.map((mark, index) => <Mark key={index} type={mark} />)}
          </span>
        ) : <span className="rw-muted">—</span>}
      </td>
      <td>
        {student.completed
          ? formatDate(student.completed.completedAt)
          : <span className="rw-muted">{t("reading:assignments.notSubmitted")}</span>}
      </td>
      <td className="rw-end">
        {student.completed && (
          <button
            type="button"
            className="rw-link"
            onClick={() => onView(String(student._id))}
            aria-label={t("reading:assignments.toggleAnswers", { name })}
          >
            {t("reading:workspace.viewAnswers")}
          </button>
        )}
      </td>
    </tr>
  );
});

function Answers({ student, students, questions, thinking, onBack, onView }) {
  const { t } = useTranslation(["reading"]);
  const submitted = students.filter((item) => item.completed);
  const index = submitted.findIndex((item) => item._id === student._id);
  const previous = submitted[index - 1];
  const next = submitted[index + 1];
  const responses = student.completed.responses;

  return (
    <div>
      <div className="rw-answers-bar">
        <button type="button" className="rw-btn" onClick={onBack}>
          <HiArrowLeft size={16} className="rw-flip" aria-hidden="true" />
          {t("reading:workspace.allStudents")}
        </button>
        <h3>{studentFullName(student)}</h3>
        <Score student={student} />
        <LevelCell level={student.completed?.level} />
        <span className="rw-spacer" />
        <button type="button" className="rw-btn" disabled={!previous} onClick={() => onView(String(previous._id))}>
          {t("reading:workspace.previous")}
        </button>
        <button type="button" className="rw-btn" disabled={!next} onClick={() => onView(String(next._id))}>
          {t("reading:workspace.nextStudent")}
        </button>
      </div>

      {questions.length === 0 && thinking.length === 0 ? (
        <p className="rw-muted">{t("reading:assignments.noQuestionsForReading")}</p>
      ) : (
        <ul className="rw-answers">
          {questions.map((question) => {
            const answer = answerForQuestion(responses, question._id);
            const correct = isObjectiveCorrect(question, answer);
            return (
              <li key={question._id} className={`rw-answer is-${correct ? "right" : "wrong"}`}>
                <Mark type={correct ? "right" : "wrong"} size={14} />
                <div>
                  <strong>{question.question}</strong>
                  <p>
                    {t("reading:assignments.studentAnswer", {
                      answer: objectiveAnswerLabel(question, answer) ?? t("reading:assignments.skipped"),
                    })}
                  </p>
                  {!correct && (
                    <p className="rw-good">
                      {t("reading:assignments.correctAnswer", {
                        answer: question.options?.[question.correctIndex] ?? "—",
                      })}
                    </p>
                  )}
                </div>
              </li>
            );
          })}
          {thinking.map((question) => (
            <li key={question._id} className="rw-answer is-written">
              <Mark type="written" size={14} />
              <div>
                <strong>{question.question}</strong>
                <p className="rw-pre">
                  {String(answerForQuestion(responses, question._id) ?? "").trim()
                    || t("reading:assignments.skipped")}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const NONE = [];

export default function StudentWork({ results, studentId, onView, onBack, formatDate, formatTime }) {
  const { t } = useTranslation(["reading"]);
  const [filter, setFilter] = useState("all");
  const students = results.students || NONE;
  const questions = results.assignment.text.comprehensionQuestions || NONE;
  const thinking = results.assignment.text.criticalThinkingQuestions || NONE;
  const submittedCount = useMemo(() => students.filter((item) => item.completed).length, [students]);
  const open = students.find((item) => String(item._id) === studentId && item.completed);

  if (open) {
    return (
      <Answers
        student={open}
        students={students}
        questions={questions}
        thinking={thinking}
        onBack={onBack}
        onView={onView}
      />
    );
  }

  if (students.length === 0) {
    return <p className="rw-muted">{t("reading:assignments.noRoster")}</p>;
  }

  const shown = students.filter(
    (item) => filter === "all" || (filter === "submitted") === Boolean(item.completed),
  );
  const filters = [
    ["all", students.length, "studentFilterAll"],
    ["submitted", submittedCount, "studentFilterSubmitted"],
    ["pending", students.length - submittedCount, "studentFilterPending"],
  ];

  return (
    <div>
      <div className="rw-segments" role="group" aria-label={t("reading:assignments.studentFilterLabel")}>
        {filters.map(([value, count, key]) => (
          <button key={value} type="button" aria-pressed={filter === value} onClick={() => setFilter(value)}>
            {t(`reading:assignments.${key}`, { count })}
          </button>
        ))}
      </div>
      <div className="rw-table-wrap">
        <table className="rw-table">
          <thead>
            <tr>
              <th scope="col">{t("reading:assignments.columns.student")}</th>
              <th scope="col">{t("reading:assignments.columns.score")}</th>
              <th scope="col">{t("reading:assignments.columns.level")}</th>
              <th scope="col">{t("reading:assignments.columns.answers")}</th>
              <th scope="col">{t("reading:assignments.columns.status")}</th>
              <th scope="col">
                <span className="reading-sr-only">{t("reading:assignments.columns.actions")}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {shown.map((student) => (
              <StudentRow
                key={student._id}
                student={student}
                questions={questions}
                thinking={thinking}
                gate={Boolean(results.assignment.readingGate?.enabled)}
                onView={onView}
                formatDate={formatDate}
                formatTime={formatTime}
              />
            ))}
          </tbody>
        </table>
      </div>
      {(questions.length > 0 || thinking.length > 0) && (
        <p className="rw-key">
          <span><Mark type="right" /> {t("reading:workspace.keyRight")}</span>
          <span><Mark type="wrong" /> {t("reading:workspace.keyWrong")}</span>
          <span><Mark type="written" /> {t("reading:workspace.keyWritten")}</span>
        </p>
      )}
    </div>
  );
}
