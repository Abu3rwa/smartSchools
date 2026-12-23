import { useState } from 'react';

/**
 * Text that belongs to the form but is typed here: each key redraws only this
 * box, and the form gets the text when the teacher leaves it.
 */
const useDraftText = (value) => {
  const [text, setText] = useState(value || '');
  const [seen, setSeen] = useState(value);
  // Another draft was opened, or a refused change was put back.
  if (seen !== value) {
    setSeen(value);
    setText(value || '');
  }
  return [text, setText];
};

export default useDraftText;
