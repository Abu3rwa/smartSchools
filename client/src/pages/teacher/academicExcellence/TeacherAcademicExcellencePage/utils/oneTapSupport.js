/**
 * One-tap respond (teaching status, new scoring only). Pure rules for the
 * card: which support step to offer, which students can still join a running
 * round, and the address that opens the lesson builder for a support lesson.
 */

const ids = (list) => (Array.isArray(list) ? list.map(String) : []);

const hasRecheck = (cycle) => (Array.isArray(cycle?.actions) ? cycle.actions : [])
  .some((action) => action?.type === 'recheck');

/**
 * 'start'   no round yet and students are Not yet: draft a round in one tap.
 * 'review'  the round has drafted questions waiting for the teacher.
 * 'redraft' the round has nothing drafted or sent yet (a draft failed).
 * 'running' the practice and re-check were sent.
 * 'off'     anything else, or the switch is off.
 */
export const oneTapStateFor = ({ teachingStatus, summary, cycle, readOnly = false } = {}) => {
  if (readOnly || teachingStatus?.enabled !== true) return 'off';
  if (cycle?.status === 'open') {
    if (hasRecheck(cycle)) return 'running';
    if (cycle.hasDraft) return 'review';
    return 'redraft';
  }
  return ids(summary?.notYetStudentIds).length > 0 ? 'start' : 'off';
};

/** Not yet and Approaching students who are not in the running round. */
export const addableStudentIds = ({ summary, cycle } = {}) => {
  if (cycle?.status !== 'open') return [];
  const inRound = new Set(ids(cycle.studentIds));
  const seen = new Set();
  const result = [];
  for (const id of [...ids(summary?.notYetStudentIds), ...ids(summary?.approachingStudentIds)]) {
    if (inRound.has(id) || seen.has(id)) continue;
    seen.add(id);
    result.push(id);
  }
  return result;
};

/**
 * The lesson builder address for a support lesson. Only the standard's own
 * words go in, never student names or the questions they missed.
 */
export const supportLessonPath = ({ standard, subjectName = '', language = 'en', title = '' } = {}) => {
  const source = [
    [standard?.code, standard?.name].filter(Boolean).join(' '),
    standard?.description || ''
  ].map((part) => String(part || '').trim()).filter(Boolean).join('\n');
  const params = new URLSearchParams({
    from: 'support',
    title: String(title || '').trim(),
    subject: String(subjectName || '').trim(),
    source,
    lang: language === 'ar' ? 'ar' : 'en'
  });
  return `/portal/live-lessons/ai-builder?${params.toString()}`;
};

/** Translation key for a one-tap or draft error code. */
export const supportDraftErrorKey = (code) => {
  if (code === 'SUPPORT_PACK_NOT_ENOUGH_QUESTIONS') return 'supportPack.notEnough';
  if (code === 'REASSESSMENT_CAP_REACHED') return 'supportPack.capReached';
  if (code === 'SUPPORT_PACK_EXISTS') return 'supportPack.alreadySent';
  if (code === 'SUPPORT_PACK_NO_STUDENTS' || code === 'SUPPORT_PACK_UNKNOWN_STUDENT') return 'supportPack.noStudents';
  if (code === 'AI_GENERATION_FAILED') return 'supportPack.draftFailed';
  if (code === 'SUPPORT_DRAFT_MISSING') return 'oneTap.draftMissing';
  if (code === 'SUPPORT_DRAFT_EMPTY') return 'oneTap.keepOne';
  if (code === 'TEACHING_STATUS_OFF') return 'oneTap.switchOff';
  return 'oneTap.draftFailed';
};
