import { OTHER_CATEGORY, PRACTICE_CATEGORY } from './studentWork.js';

/** The gradebook's own word for a category, in the student's language. */
export const categoryLabel = ({ key, label, labelAr }, t, language = '') => {
  const own = language.startsWith('ar') && labelAr ? labelAr : label;
  if (own) return own;
  if (key === PRACTICE_CATEGORY || key === OTHER_CATEGORY) return t(`work.types.${key}`);
  return key.replace(/_/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
};
