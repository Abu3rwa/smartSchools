// Copy prompt per standard: the formats a teacher can ask their AI for.
export const STANDARD_PROMPT_KINDS = ['full_pack', 'live_lesson', 'google_form', 'in_app', 'study_guide'];

// The groups that can get a prompt on a standard's card, with their students.
export const promptGroupsFor = (summary = {}) => {
  const notYet = Array.isArray(summary?.notYetStudentIds) ? summary.notYetStudentIds.length : 0;
  const approaching = Array.isArray(summary?.approachingStudentIds) ? summary.approachingStudentIds.length : 0;
  return {
    not_yet: notYet,
    approaching
  };
};

export { copyText as copyPromptText } from '../../../../../utils/copyText.js';
