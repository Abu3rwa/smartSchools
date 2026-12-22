export const NOTIFICATION_TYPES = {
  GRADE_UPDATE: "grade_update",
  DAILY_REPORT: "daily_report",
  DAILY_CLASSWORK_UPDATE: "daily_classwork_update",
  MONTHLY_REPORT: "monthly_report",
  SEMESTER_REPORT: "semester_report",
  ATTENDANCE: "attendance",
  ANNOUNCEMENT: "announcement",
  CUSTOM: "custom",
  AI_REPORT: "ai_report",
  GRADEBOOK_SUMMARY: "gradebook_summary",
  ATTENDANCE_REQUEST: "attendance_request",
  ATTENDANCE_REQUEST_STATUS: "attendance_request_status",
  ASSIGNMENT_POSTED: "assignment_posted",
  ASSIGNMENT_GRADED: "assignment_graded",
  ASSIGNMENT_COMPLETED: "assignment_completed",
  HOMEWORK_POSTED: "homework_posted",
  HOMEWORK_DUE_REMINDER: "homework_due_reminder",
  HOMEWORK_GRADED: "homework_graded",
  SUBSCRIPTION_TRIAL_ENDING: "subscription_trial_ending",
  SUBSCRIPTION_TRIAL_EXPIRED: "subscription_trial_expired",
  SUBSCRIPTION_EXPIRING: "subscription_expiring",
  SUBSCRIPTION_EXPIRED: "subscription_expired",
  SUBSCRIPTION_PAYMENT_FAILED: "subscription_payment_failed",
  SUBSCRIPTION_RENEWED: "subscription_renewed",
  SUBSCRIPTION_CANCELLED: "subscription_cancelled",
  SUBSCRIPTION_UPGRADED: "subscription_upgraded",
  SUBSCRIPTION_DOWNGRADED: "subscription_downgraded",
  USAGE_LIMIT_WARNING: "usage_limit_warning",
  // Academic Excellence
  ACADEMIC_EXCELLENCE_MASTERY_CHANGE: "academic_excellence_mastery_change",
  ACADEMIC_EXCELLENCE_AT_RISK: "academic_excellence_at_risk",
  ACADEMIC_EXCELLENCE_TASK_ASSIGNED: "academic_excellence_task_assigned",
  ACADEMIC_EXCELLENCE_TASK_OVERDUE: "academic_excellence_task_overdue",
  ACADEMIC_EXCELLENCE_WEEKLY_DIGEST: "academic_excellence_weekly_digest",
  ACADEMIC_EXCELLENCE_MILESTONE: "academic_excellence_milestone",
  ASSESSMENT_PROGRESS_REPORT: "assessment_progress_report",
  // Assignment Reminders
  ASSIGNMENT_REMINDER: "assignment_reminder",
  // PLP / Character Development
  PLP_TASK_ASSIGNED: "plp_task_assigned",
  PLP_TASK_REVIEWED: "plp_task_reviewed",
  // Teacher messages shown on the student dashboard
  STUDENT_PRACTICE_MESSAGE: "student_practice_message",
  // Student Support
  SUPPORT_PLAN_PUBLISHED: "support_plan_published",
  SUPPORT_PLAN_CLOSED: "support_plan_closed",
  // Inbox Assistant
  INBOX_DEADLINE_REMINDER: "inbox_deadline_reminder",
  INBOX_CALENDAR_OVERLAP: "inbox_calendar_overlap",
  INBOX_NEWSLETTER_AUTOREPLY_SENT: "inbox_newsletter_autoreply_sent",
  INBOX_HOMEWORK_AUTOREPLY_SENT: "inbox_homework_autoreply_sent",
};

export const NOTIFICATION_TYPE_VALUES = Object.freeze(
  Object.values(NOTIFICATION_TYPES),
);
