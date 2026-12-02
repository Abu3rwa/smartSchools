export const ASSESSMENT_ROLES = ['pre_check', 'quick_check', 'unit_test', 'performance_task'];

// Evidence source types that can be stored as a unit link, mapped to the link
// source type the link API expects. In-app quizzes and live lessons have no
// storable link source, so they are read-only in the hub.
const LINK_SOURCE_TYPE = {
  standards_test: 'standard_assignment',
  gradebook_assessment: 'gradebook_assessment',
  google_form: 'google_form'
};

export const linkSourceFor = (sourceType) => LINK_SOURCE_TYPE[sourceType] || null;

// Groups assessments by role in a stable order, with anything role-less (a live
// lesson, an unclassified source) collected into a trailing "other" bucket
// instead of being dropped.
export const groupAssessments = (assessments = []) => {
  const byRole = new Map(ASSESSMENT_ROLES.map((role) => [role, []]));
  const other = [];

  for (const item of assessments) {
    if (item?.role && byRole.has(item.role)) {
      byRole.get(item.role).push(item);
    } else {
      other.push(item);
    }
  }

  const groups = ASSESSMENT_ROLES
    .map((role) => ({ role, rows: byRole.get(role) }))
    .filter((group) => group.rows.length > 0);

  if (other.length > 0) groups.push({ role: 'other', rows: other });

  return groups;
};
