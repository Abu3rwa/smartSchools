import MarkedText from "../../../../components/student/question/MarkedText";
import { questionParts } from "../utils/questionParts";
import { normalizeWireType } from "../utils/skillpathResponses";

/** The instruction in bold, and the sentence to work on in its own box. */
const QuestionPrompt = ({ item, headingRef, t }) => {
  const { instruction, ask, body, lines } = questionParts({ prompt: item.prompt, type: normalizeWireType(item.type) });
  return (
    <>
      <h1 ref={headingRef} tabIndex={-1} dir="auto" aria-describedby={body ? "skp-sentence" : undefined}>
        {ask ? t(`play.ask.${ask}`) : <MarkedText>{instruction}</MarkedText>}
      </h1>
      {body ? (
        <div id="skp-sentence" className="skp-sentence">
          {lines ? lines.map((line) => (
            <p key={line.number} className="skp-sentence__line" dir="auto">
              <strong>{line.number}</strong><span><MarkedText>{line.text}</MarkedText></span>
            </p>
          )) : <p dir="auto"><MarkedText>{body}</MarkedText></p>}
        </div>
      ) : null}
    </>
  );
};

export default QuestionPrompt;
