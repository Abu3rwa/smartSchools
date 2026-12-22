export const UNIT_ASSESSMENT_ROLES = ['pre_check', 'quick_check', 'unit_test', 'performance_task'];

export const UNIT_ASSESSMENT_SOURCE_TYPES = ['standard_assignment', 'gradebook_assessment', 'google_form'];

export const UNIT_RESOURCE_KINDS = ['link', 'drive_file', 'live_lesson'];

export const EVIDENCE_SOURCE_TYPES = ['standards_test', 'standards_practice', 'gradebook_assessment', 'google_form', 'in_app_quiz', 'live_lesson', 'teacher_check'];

export const EVIDENCE_PRECISION = ['question', 'standard_section', 'whole_assessment'];

export const EVIDENCE_PURPOSES = ['formative', 'summative', 'unclassified'];

// Grade types/categories that count as summative evidence for the reported
// level. Everything else in the gradebook is formative (research §4.2).
export const SUMMATIVE_GRADE_TYPES = ['monthly_test', 'midterm_exam', 'semester_exam', 'final_exam', 'test', 'exam'];

export const EVIDENCE_LEVELS = ['met', 'not_yet', 'insufficient', 'no_evidence'];

// Highest level a teacher override may set; the school policy's levelCount
// is the runtime ceiling, this is only the schema-wide bound.
export const STANDARD_LEVEL_OVERRIDE_MAX_LEVEL = 5;

export const RETEACH_DECISIONS = ['none', 'individual', 'small_group', 'whole_class'];

export const RETEACH_CYCLE_DECISIONS = ['individual', 'small_group', 'whole_class', 'move_on', 'extend'];

export const RETEACH_ACTION_TYPES = ['reteach_lesson', 'live_lesson', 'practice', 'recheck'];

export const RETEACH_CYCLE_STATUSES = ['open', 'closed', 'undone'];

// How an imported standard is handled: skip it, create it, link the existing
// one, or keep both. `custom` is the legacy CSV value for "create".
export const IMPORT_STANDARD_DECISION_ACTIONS = ['skip', 'create', 'custom', 'use_existing', 'keep_both'];

// Short messages a teacher sends to students in a support round.
export const STUDENT_MESSAGE_KINDS = Object.freeze({
    PRACTICE_REMINDER: 'practice_reminder',
    WELL_DONE: 'well_done'
});
