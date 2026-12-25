const HOME_ROWS = 6;

const TESTS = ['quiz', 'test', 'midterm_exam', 'final_exam'];

const belongsTo = {
  all: () => true,
  practice: ({ category }) => category === 'practice',
  tests: ({ category }) => TESTS.includes(category),
  reading: ({ category, isWriting }) => isWriting || category === 'reading',
  goals: () => false,
};

/**
 * The rows of one tab: the student's work that fits it, then work from other
 * parts of the portal that is still to do.
 */
export const homeTabRows = ({ tab, rows, extra = [] }) => [
  ...rows.filter(belongsTo[tab]),
  ...extra.filter((row) => !row.done),
].slice(0, HOME_ROWS);
