import React, { useState } from "react";
import { buildAnswerPanel, buildSignalList } from "../../utils/liveAnswerPanel.js";
import "./LiveConsole.css";

const STATUS_TEXT = { correct: "Correct", wrong: "Not correct", pending: "To mark" };

/**
 * The teacher's live answer panel: how many answered, a bar per option with who chose it,
 * and who still has to answer. Names can be hidden before the screen is projected.
 */
export default function LiveAnswersPanel({ summary, roster, showNames, questionOpen, revealed, hasQuestion, signals }) {
  const [showAnswers, setShowAnswers] = useState(false);
  const panel = buildAnswerPanel(summary, roster);
  const status = !hasQuestion ? "No question" : revealed ? "Released" : questionOpen ? "Answers open" : "Closed";
  const statusTone = !hasQuestion ? "muted" : revealed ? "closed" : questionOpen ? "open" : "muted";
  const keyVisible = revealed || showNames;
  const signalList = buildSignalList(signals, roster);

  return (
    <section className="live-control-card live-answers-card" aria-label="Live answers">
      <div className="live-answers-head">
        <h2>Live answers</h2>
        <span className={`live-answers-status ${statusTone}`}>{status}</span>
      </div>
      {signalList.any && (
        <div className="live-signals-strip" role="status" aria-label="Student signals">
          {signalList.stuck.length > 0 && (
            <span className="live-signal-pill stuck" title={showNames ? signalList.stuck.join(", ") : undefined}>
              {signalList.stuck.length} stuck{showNames ? `: ${signalList.stuck.join(", ")}` : ""}
            </span>
          )}
          {signalList.tooFast.length > 0 && (
            <span className="live-signal-pill fast" title={showNames ? signalList.tooFast.join(", ") : undefined}>
              {signalList.tooFast.length} say too fast{showNames ? `: ${signalList.tooFast.join(", ")}` : ""}
            </span>
          )}
        </div>
      )}
      {!hasQuestion || !panel ? (
        <p className="live-answers-empty">
          No question on this slide. Answers show here as soon as you reach a question.
        </p>
      ) : (
        <>
          <div className="live-answers-count">
            <strong>{panel.answered}</strong>
            <span>of {panel.total} answered</span>
            {panel.changed > 0 && (
              <small>{panel.changed} changed {panel.changed === 1 ? "their answer" : "their answers"}</small>
            )}
          </div>
          <div
            className="live-answers-progress"
            role="progressbar"
            aria-label="Students who answered"
            aria-valuemin={0}
            aria-valuemax={panel.total}
            aria-valuenow={panel.answered}
          >
            <span style={{ width: `${panel.progress}%` }} />
          </div>
          {!panel.showOptions && panel.answered > 0 && (
            <div className="live-answers-tally">
              <span className="correct">{panel.correct} correct</span>
              <span className="wrong">{panel.wrong} not correct</span>
              {panel.pending > 0 && <span className="pending">{panel.pending} to mark</span>}
            </div>
          )}
          {panel.showOptions && (
            <ul className="live-answers-options">
              {panel.options.map((option) => {
                const tone = revealed ? (option.correct ? "correct" : "wrong") : "open";
                return (
                  <li key={option.id}>
                    <div className="live-answers-option-line">
                      <span className={`live-answers-letter ${tone}`}>{option.letter}</span>
                      <span className="live-answers-option-text" dir="auto">{option.text}</span>
                      {option.correct && keyVisible && <span className="live-answers-key">Answer</span>}
                      <strong>{option.count}</strong>
                    </div>
                    <div className="live-answers-bar">
                      <span className={tone} style={{ width: `${option.percent}%` }} />
                    </div>
                    {showNames && option.names.length > 0 && (
                      <div className="live-answers-names">
                        {option.names.map((name, index) => (
                          <span key={`${name}-${index}`} dir="auto">{name}</span>
                        ))}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {panel.levelled && (
            <p className="live-answers-note">This slide has levelled versions, so choices aren't grouped.</p>
          )}
          {showNames && panel.students.length > 0 && (
            <div className="live-answers-section">
              <button
                type="button"
                className="live-answers-toggle"
                aria-expanded={showAnswers}
                onClick={() => setShowAnswers((open) => !open)}
              >
                {showAnswers ? "Hide each answer" : "See each answer"}
              </button>
              {showAnswers && (
                <ul className="live-answers-students">
                  {panel.students.map((row) => (
                    <li key={row.studentId}>
                      <span className={`live-answer-state ${row.status === "pending" ? "unanswered" : row.status}`} />
                      <span className="live-answers-student-name" dir="auto">{row.name}</span>
                      <span className="live-answers-student-answer" dir="auto">{row.answer || "-"}</span>
                      <small>{STATUS_TEXT[row.status] || ""}{row.changed ? " · changed" : ""}</small>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
          <div className="live-answers-section">
            <div className="live-answers-subhead">
              <span>Not answered yet</span>
              <strong>{panel.notAnswered.length}</strong>
            </div>
            {showNames ? (
              <ul className="live-answers-missing">
                {panel.notAnswered.map((student) => (
                  <li key={student.studentId}>
                    <span className={`live-presence-dot ${student.presence}`} />
                    <span dir="auto">{student.name}</span>
                    <small>{student.label}</small>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="live-answers-note">Names are hidden for projecting. Turn them on in Settings.</p>
            )}
          </div>
        </>
      )}
    </section>
  );
}
