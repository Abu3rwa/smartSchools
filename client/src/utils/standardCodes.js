// What every code of a subject starts with: the standards set, then the subject
// and the grade. "CCSS.ELA-LITERACY.RL.5.1" -> "RL.5.1", "ELA.5.L.2.B" -> "L.2.B".
const STANDARDS_SET = /^CCSS\.[A-Z-]+\.(?:CONTENT\.|PRACTICE\.)?(?=.)/i;
const SUBJECT_AND_GRADE = /^[A-Za-z]{2,}\.(?:K|\d{1,2})\.(?=[A-Za-z])/;

export const shortCode = (code) => String(code || '').trim().replace(STANDARDS_SET, '').replace(SUBJECT_AND_GRADE, '');

/** The label of every column. Two standards that would look the same keep their full code. */
export const shortCodes = (standards = []) => {
  const seen = new Map();
  for (const standard of standards) {
    const short = shortCode(standard.code);
    seen.set(short, (seen.get(short) || 0) + 1);
  }
  return new Map(standards.map((standard) => {
    const short = shortCode(standard.code);
    return [String(standard.id), (seen.get(short) > 1 ? standard.code : short) || standard.name || ''];
  }));
};
