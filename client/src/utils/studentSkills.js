// "Meets" is level 3, or level 4 on a five-level scale, as in the report.
const meetsLevel = (levelCount) => (levelCount === 5 ? 4 : 3);

/** The report's word for a level, as a text key. */
export const levelKey = (level, levelCount = 4) => {
  const meets = meetsLevel(levelCount);
  if (level <= 1) return 'beginning';
  if (level < meets) return 'developing';
  return level === meets ? 'meets' : 'exceeds';
};

/** One entry per level of the scale: true for each level already reached. */
export const levelSteps = (level, levelCount = 4) => (
  Array.from({ length: levelCount }, (_, index) => index < level)
);

const EMPTY = { subjects: [], subjectId: null, levelCount: 4, skills: [] };

/** A server that does not know skills yet answers 404: there is nothing to show, not an error. */
export const readSkills = async (request) => {
  try {
    return { ...EMPTY, ...(await request()) };
  } catch (error) {
    if (error?.response?.status === 404) return EMPTY;
    throw error;
  }
};
