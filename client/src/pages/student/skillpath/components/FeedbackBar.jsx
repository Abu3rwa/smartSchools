import { StatusIcon } from "./statusLook";

/**
 * The row under the answers: what happened, and the one button. The button
 * keeps its place whatever the words are.
 */
const FeedbackBar = ({ feedback, help, children }) => (
  <footer className={`skp-foot${feedback ? ` is-${feedback.tone}` : ""}`}>
    <div className="skp-foot__words" role="status">
      {feedback ? (
        <>
          <StatusIcon status={feedback.tone} size={44} />
          <div>
            <p className="skp-foot__title" dir="auto">{feedback.title}</p>
            {feedback.answer ? <p className="skp-foot__answer" dir="auto">{feedback.answer}</p> : null}
            {feedback.text ? <p dir="auto">{feedback.text}</p> : null}
          </div>
        </>
      ) : <p>{help}</p>}
    </div>
    {children}
  </footer>
);

export default FeedbackBar;
