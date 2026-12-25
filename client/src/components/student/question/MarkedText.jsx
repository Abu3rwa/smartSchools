import { markedParts } from './markedText';

/** A teacher's words, with their bold, italic and underlined parts. */
const MarkedText = ({ children }) => markedParts(children).map((part, index) => {
  let shown = part.text;
  if (part.italic) shown = <em>{shown}</em>;
  if (part.bold) shown = <strong>{shown}</strong>;
  if (part.underline) shown = <u>{shown}</u>;
  return <span key={index}>{shown}</span>;
});

export default MarkedText;
