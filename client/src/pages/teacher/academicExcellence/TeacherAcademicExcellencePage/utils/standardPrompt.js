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

// Copies text; returns false when the browser refuses, so the screen can
// leave the text in view for the teacher to copy by hand.
export const copyPromptText = async (text) => {
  if (!text) return false;
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to the older way
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return Boolean(ok);
  } catch {
    return false;
  }
};
