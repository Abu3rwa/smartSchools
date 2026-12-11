import { ReportDraft } from '../models/ReportDraft.js';

// R12: a draft that has sat in "sending" longer than this cannot still be
// sending — the process that claimed it is gone. Its outcome is unknown and it
// must never be resent automatically.
export const SENDING_LEASE_MS = 10 * 60 * 1000;

export const SENDING_LEASE_ERROR =
    "Sending did not finish within 10 minutes, so the outcome is unconfirmed. Check the delivery status before sending again.";

const leaseStartedAt = (draft) =>
    new Date(draft.sendingStartedAt || draft.updatedAt || 0).getTime();

export const sendingLeaseExpired = (draft, now = Date.now()) => {
    if (draft?.status !== 'sending') return false;
    return now - leaseStartedAt(draft) > SENDING_LEASE_MS;
};

/**
 * Flip a stale "sending" draft (single doc, or every stale one in a scope) to
 * "unknown". Returns true only when the passed draft was actually changed.
 */
export const expireStaleSending = async ({ schoolId, teacherId, draft } = {}) => {
    if (draft) {
        if (!sendingLeaseExpired(draft)) return false;
        draft.status = 'unknown';
        draft.sendError = SENDING_LEASE_ERROR;
        await draft.save();
        return true;
    }

    const cutoff = new Date(Date.now() - SENDING_LEASE_MS);
    const query = {
        status: 'sending',
        $or: [
            { sendingStartedAt: { $lte: cutoff } },
            { sendingStartedAt: null, updatedAt: { $lte: cutoff } }
        ]
    };
    if (schoolId) query.school = schoolId;
    if (teacherId) query.teacher = teacherId;
    await ReportDraft.updateMany(query, {
        $set: { status: 'unknown', sendError: SENDING_LEASE_ERROR }
    });
    return false;
};
