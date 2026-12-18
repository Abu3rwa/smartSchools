// The view of one missed question: what the card shows, decided in one place so
// it can be tested without a browser. Colour is never the only signal, so every
// state also carries an icon and words, and each option has a spoken label such
// as "Option B, cat, student's answer, incorrect".

const joined = (parts) => parts.filter(Boolean).join(', ');

export const buildMissedQuestionView = (question, t, { ordinal = 1 } = {}) => {
  const options = Array.isArray(question?.options) ? question.options : [];
  const studentsAnswer = t('unitResults.drawer.studentsAnswer');
  const correctLabel = t('unitResults.drawer.correctAnswer');
  const noAnswer = t('unitResults.drawer.noAnswer');
  const hasNumber = Number.isFinite(Number(question?.number)) && question?.number !== null;

  const optionViews = options.map((option) => {
    const chosen = option.isChosen === true;
    const correct = option.isCorrect === true;
    const notes = [];
    if (chosen) notes.push(studentsAnswer);
    if (correct) notes.push(correctLabel);
    const state = correct ? 'correct' : (chosen ? 'wrong' : 'plain');
    return {
      key: `${option.label}-${option.text}`,
      label: option.label,
      text: option.text,
      state,
      icon: correct ? '✓' : (chosen ? '✗' : ''),
      notes,
      aria: joined([
        t('unitResults.drawer.optionWord', { label: option.label }),
        option.text,
        chosen ? studentsAnswer : '',
        correct ? correctLabel : '',
        chosen && !correct ? t('unitResults.drawer.incorrectWord') : ''
      ])
    };
  });

  const blank = question?.isBlank === true;
  const studentText = blank ? noAnswer : String(question?.chosenAnswer || '').trim() || noAnswer;
  const correctText = String(question?.correctAnswer || '').trim();

  let kind = 'open';
  if (optionViews.length > 0) kind = 'choice';
  else if (question?.optionsMissing === true) kind = 'unavailable';

  return {
    heading: hasNumber
      ? t('unitResults.drawer.questionNumber', { n: question.number })
      : t('unitResults.drawer.missedNumber', { n: ordinal }),
    stem: String(question?.questionText || question?.questionKey || ''),
    kind,
    options: optionViews,
    // The red and green boxes for questions answered in words, and the fallback
    // when the choices were not stored.
    answerBoxes: kind === 'choice'
      ? (blank ? [{ tone: 'wrong', icon: '✗', label: studentsAnswer, text: studentText, blank }] : [])
      : [
        { tone: 'wrong', icon: '✗', label: studentsAnswer, text: studentText, blank },
        ...(correctText ? [{ tone: 'correct', icon: '✓', label: kind === 'open' ? t('unitResults.drawer.expectedAnswer') : correctLabel, text: correctText, blank: false }] : [])
      ],
    note: kind === 'unavailable' ? t('unitResults.drawer.optionsUnavailable') : '',
    blank,
    summary: [
      `${studentsAnswer}: ${studentText}`,
      correctText ? `${correctLabel}: ${correctText}` : ''
    ].filter(Boolean).join(' · ')
  };
};
