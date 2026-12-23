import { DRAFT_STATUSES } from './constants.js';

const ADMIN_ROLES = ['admin', 'super_admin'];

export const userIsAdmin = (user) =>
  ADMIN_ROLES.includes(user?.role) ||
  (Array.isArray(user?.roles) && user.roles.some((role) => ADMIN_ROLES.includes(role)));

// What the delivery status means for the teacher, in one place: the wording
// must never claim a family got the email when the provider answer is unknown.
// `key` is a `reportGenerator` translation key, so EN and AR cannot drift.
export const statusChip = (status) => {
  switch (status) {
    case DRAFT_STATUSES.DRAFT:    return { cls: 'is-draft',    key: 'statusDraft' };
    case DRAFT_STATUSES.APPROVED: return { cls: 'is-approved', key: 'statusApproved' };
    case DRAFT_STATUSES.SENT:     return { cls: 'is-sent',     key: 'statusSent' };
    case DRAFT_STATUSES.SENDING:  return { cls: 'is-sending',  key: 'statusSending' };
    case DRAFT_STATUSES.PARTIAL:  return { cls: 'is-failed',   key: 'statusPartial' };
    case DRAFT_STATUSES.UNKNOWN:  return { cls: 'is-sending',  key: 'statusUnknown' };
    case DRAFT_STATUSES.FAILED:   return { cls: 'is-failed',   key: 'statusFailed' };
    case DRAFT_STATUSES.CANCELLED: return { cls: 'is-draft',   key: 'statusCancelled' };
    default: return null;
  }
};

// Mirrors the server's send guards: approved/failed resend the whole frozen
// email, partial resends only the failed addresses, unknown is never resent.
// R13: cancel exists only while nothing has reached the family.
export const actionsFor = (status) => ({
  canApprove: status === DRAFT_STATUSES.DRAFT,
  canSend: status === DRAFT_STATUSES.APPROVED || status === DRAFT_STATUSES.FAILED,
  canReopen: [DRAFT_STATUSES.APPROVED, DRAFT_STATUSES.FAILED, DRAFT_STATUSES.PARTIAL].includes(status),
  canRetryFailed: status === DRAFT_STATUSES.PARTIAL,
  canCheckDelivery: status === DRAFT_STATUSES.UNKNOWN || status === DRAFT_STATUSES.PARTIAL,
  canCancel: [DRAFT_STATUSES.DRAFT, DRAFT_STATUSES.APPROVED, DRAFT_STATUSES.FAILED].includes(status),
  canPrint: status === DRAFT_STATUSES.APPROVED || status === DRAFT_STATUSES.SENT,
  isSent: status === DRAFT_STATUSES.SENT
});

// The send returns { results }, the status endpoint returns { details }.
export const deliveryRows = (payload) => {
  if (Array.isArray(payload)) return payload;
  if (!payload) return [];
  return payload.details || payload.results || [];
};

// Returns the translation key plus the parts to interpolate, so neither the
// chip nor the sentence carries language here.
export const deliveryRowCopy = (row) => {
  switch (row?.status) {
    case 'sent': return { key: 'deliveryDelivered' };
    case 'failed':
      return { key: 'deliveryFailed', error: row.error || null, fallbackKey: 'deliveryFailedReason' };
    case 'unknown':
      return { key: 'deliveryUnconfirmed', error: row.error || null, fallbackKey: 'deliveryUnconfirmedReason' };
    case 'bounced':
      return { key: 'deliveryBounced', error: row.error || null, fallbackKey: 'deliveryBouncedReason' };
    default: return { key: 'deliveryPending' };
  }
};

// R8: one sentence the teacher can act on before spending any AI credits.
export const summarizeEvidenceSources = (sources = {}) => {
  const entries = Object.values(sources || {});
  return {
    available: entries.filter((source) => source?.status === 'ok').length,
    empty: entries.filter((source) => source?.status === 'no_data').length,
    failed: entries.filter((source) => source?.status === 'failed').length,
    records: entries.reduce((sum, source) => sum + (Number(source?.recordCount) || 0), 0)
  };
};

// What one source card says under its name. The dot adds colour, never the meaning.
// Sessions and lesson checks are counted in sessions and checks, not rows: a
// student with four sessions run and none answered must not read "0 records".
export const sourceStatusCopy = (source, key) => {
  if (source?.status === 'failed') return { key: 'sourceUnreadable' };
  if (source?.status === 'no_data') return { key: 'sourceNoRecords' };
  if (source?.status !== 'ok') return null;

  const metrics = source.metrics || {};
  if (key === 'liveLessons' && Number.isFinite(metrics.sessionsAvailable)) {
    return {
      key: 'sourceLiveSessions',
      params: {
        answered: Number(metrics.sessionsAnswered) || 0,
        sessions: metrics.sessionsAvailable
      }
    };
  }
  if (key === 'classwork' && Number.isFinite(metrics.checksRun)) {
    return {
      key: 'sourceLessonChecks',
      params: {
        completed: Number(metrics.checksSubmitted) || 0,
        checks: metrics.checksRun
      }
    };
  }
  return { key: 'sourceRecords', records: source.recordCount || 0 };
};

// Interpolation parts for t(copy.key, ...): generic rows carry `records`,
// counted sources carry named `params`.
export const sourceStatusParams = (copy) =>
  copy?.params || (copy?.records != null ? { records: copy.records, count: copy.records } : {});

export const sourceStatusTone = (source) => {
  if (source?.status === 'failed') return 'is-red';
  if (source?.status === 'no_data') return 'is-grey';
  if (source?.status === 'ok') return 'is-green';
  return null;
};

// Colour is never the only signal: the row also shows the copy above.
export const deliveryRowDot = (row) => (
  row?.status === 'sent' ? 'is-green'
    : row?.status === 'failed' || row?.status === 'bounced' ? 'is-red'
    : row?.status === 'unknown' ? 'is-grey'
    : 'is-amber'
);

// School-wide templates would silently change other teachers' reports.
export const canUseSchoolScope = (user) => userIsAdmin(user);

// Edit/Delete are offered only to the creator or an administrator, matching
// the server check in updateReportProfile/deleteReportProfile.
export const canManageProfile = (user, profile) => {
  if (!user || !profile) return false;
  if (userIsAdmin(user)) return true;
  const createdBy = profile.createdBy?._id || profile.createdBy;
  const userId = user._id || user.id;
  return Boolean(createdBy && userId && String(createdBy) === String(userId));
};

export const RECIPIENT_ROLES = [
  { key: 'student', labelKey: 'recipient.student' },
  { key: 'mother', labelKey: 'recipient.mother' },
  { key: 'father', labelKey: 'recipient.father' },
  { key: 'guardian', labelKey: 'recipient.guardian' },
  { key: 'teacher', labelKey: 'recipient.teacher' }
];

export const hasFamilyRecipient = (recipients) =>
  ['student', 'mother', 'father', 'guardian'].some((k) => recipients?.[k] !== false);
