import test from 'node:test';
import assert from 'node:assert/strict';
import {
    RECIPIENT_ROLES,
    actionsFor,
    canManageProfile,
    canUseSchoolScope,
    deliveryRowCopy,
    deliveryRows,
    hasFamilyRecipient,
    sourceStatusCopy,
    sourceStatusParams,
    sourceStatusTone,
    statusChip,
    summarizeEvidenceSources,
    userIsAdmin
} from './reportDeliveryUi.js';
import { DRAFT_STATUSES } from './constants.js';

test('every draft status has a chip key, and unconfirmed delivery is not labelled sent or failed', () => {
    for (const status of Object.values(DRAFT_STATUSES)) {
        assert.ok(statusChip(status), `missing chip for ${status}`);
        assert.match(statusChip(status).key, /^status[A-Z]/, `chip key for ${status} must be a translation key`);
    }

    assert.equal(statusChip(DRAFT_STATUSES.UNKNOWN).key, 'statusUnknown');
    assert.equal(statusChip(DRAFT_STATUSES.PARTIAL).key, 'statusPartial');
    assert.equal(statusChip(undefined), null);
});

test('an unknown delivery cannot be resent, so no family can get a duplicate by accident', () => {
    const actions = actionsFor(DRAFT_STATUSES.UNKNOWN);
    assert.equal(actions.canSend, false, 'unknown must never offer a plain resend');
    assert.equal(actions.canReopen, false, 'content must not change while the outcome is unverified');
    assert.equal(actions.canRetryFailed, false, 'retrying unknowns would resend to inboxes that already have it');
    assert.equal(actions.canCheckDelivery, true);
    assert.equal(actions.canPrint, false);
});

test('partial delivery offers a failed-only retry, not a full resend', () => {
    const actions = actionsFor(DRAFT_STATUSES.PARTIAL);
    assert.equal(actions.canRetryFailed, true);
    assert.equal(actions.canSend, false);
    assert.equal(actions.canCheckDelivery, true);
    assert.equal(actions.canReopen, true);
});

test('approved and failed drafts resend the same frozen email; draft edits, sent locks', () => {
    assert.deepEqual(actionsFor(DRAFT_STATUSES.DRAFT), {
        canApprove: true,
        canSend: false,
        canReopen: false,
        canRetryFailed: false,
        canCheckDelivery: false,
        canCancel: true,
        canPrint: false,
        isSent: false
    });

    for (const status of [DRAFT_STATUSES.APPROVED, DRAFT_STATUSES.FAILED]) {
        const actions = actionsFor(status);
        assert.equal(actions.canSend, true, `${status} must be sendable`);
        assert.equal(actions.canReopen, true, `${status} must stay fixable without spending AI credits`);
    }

    const sent = actionsFor(DRAFT_STATUSES.SENT);
    assert.equal(sent.isSent, true);
    assert.equal(sent.canSend, false);
    assert.equal(sent.canReopen, false);
    assert.equal(sent.canPrint, true);

    const sending = actionsFor(DRAFT_STATUSES.SENDING);
    assert.equal(sending.canSend, false, 'an in-flight send must not be claimed twice');
});

test('print is offered only for the frozen copy the family received', () => {
    assert.equal(actionsFor(DRAFT_STATUSES.APPROVED).canPrint, true);
    assert.equal(actionsFor(DRAFT_STATUSES.SENT).canPrint, true);
    for (const status of [DRAFT_STATUSES.DRAFT, DRAFT_STATUSES.SENDING, DRAFT_STATUSES.PARTIAL, DRAFT_STATUSES.UNKNOWN, DRAFT_STATUSES.FAILED, DRAFT_STATUSES.CANCELLED]) {
        assert.equal(actionsFor(status).canPrint, false, `${status} has no frozen printable copy`);
    }
});

test('cancel is offered only before anything can have reached the family', () => {
    for (const status of [DRAFT_STATUSES.DRAFT, DRAFT_STATUSES.APPROVED, DRAFT_STATUSES.FAILED]) {
        assert.equal(actionsFor(status).canCancel, true, `${status} is cancellable`);
    }
    for (const status of [DRAFT_STATUSES.SENDING, DRAFT_STATUSES.SENT, DRAFT_STATUSES.PARTIAL, DRAFT_STATUSES.UNKNOWN]) {
        assert.equal(actionsFor(status).canCancel, false, `${status} must not be cancellable`);
    }
});

test('delivery rows read from both the send payload and the status payload', () => {
    const fromSend = { sent: 1, failed: 1, unknown: 0, results: [
        { email: 'mother@example.test', status: 'sent' },
        { email: 'father@example.test', status: 'failed', error: 'Mailbox unavailable' }
    ] };
    const fromStatus = { total: 1, sent: 0, failed: 0, pending: 0, unknown: 1, details: [
        { email: 'student@example.test', status: 'unknown' }
    ] };

    assert.equal(deliveryRows(fromSend).length, 2);
    assert.equal(deliveryRows(fromStatus)[0].status, 'unknown');
    assert.deepEqual(deliveryRows(null), []);
    assert.deepEqual(deliveryRows([{ email: 'a@example.test', status: 'sent' }]), [
        { email: 'a@example.test', status: 'sent' }
    ]);
});

test('per-address copy distinguishes delivered, not delivered and unconfirmed', () => {
    assert.deepEqual(deliveryRowCopy({ status: 'sent' }), { key: 'deliveryDelivered' });
    assert.deepEqual(deliveryRowCopy({ status: 'failed', error: 'Rejected' }),
        { key: 'deliveryFailed', error: 'Rejected', fallbackKey: 'deliveryFailedReason' });
    assert.deepEqual(deliveryRowCopy({ status: 'unknown' }),
        { key: 'deliveryUnconfirmed', error: null, fallbackKey: 'deliveryUnconfirmedReason' });
    assert.deepEqual(deliveryRowCopy({ status: 'pending' }), { key: 'deliveryPending' });
});

test('only admins can build school-wide templates', () => {
    assert.equal(canUseSchoolScope({ role: 'teacher' }), false);
    assert.equal(canUseSchoolScope({ role: 'admin' }), true);
    assert.equal(canUseSchoolScope({ role: 'super_admin' }), true);
    assert.equal(canUseSchoolScope({ role: 'teacher', roles: ['teacher', 'admin'] }), true);
    assert.equal(canUseSchoolScope(undefined), false);
    assert.equal(userIsAdmin({ roles: ['super_admin'] }), true);
});

test('templates are editable by their creator or an admin, matching the server', () => {
    const creator = { _id: 'user-1', role: 'teacher' };
    const ownerProfile = { createdBy: 'user-1' };
    const populatedOwner = { createdBy: { _id: 'user-1', firstName: 'Sara' } };

    assert.equal(canManageProfile(creator, ownerProfile), true);
    assert.equal(canManageProfile(creator, populatedOwner), true);
    assert.equal(canManageProfile(creator, { createdBy: 'user-2' }), false);
    assert.equal(canManageProfile({ _id: 'admin-9', role: 'admin' }, { createdBy: 'user-2' }), true);
    assert.equal(canManageProfile({ _id: 'admin-9', roles: ['teacher', 'super_admin'] }, { createdBy: 'user-2' }), true);
    assert.equal(canManageProfile(null, ownerProfile), false);
    assert.equal(canManageProfile(creator, null), false);
});

test('source summaries count data, empty and unreadable sources without hiding failures', () => {
    const summary = summarizeEvidenceSources({
        grades: { status: 'ok', recordCount: 12 },
        spelling: { status: 'ok', recordCount: 3 },
        attendance: { status: 'no_data', recordCount: 0 },
        behavior: { status: 'failed', recordCount: 0 }
    });
    assert.deepEqual(summary, { available: 2, empty: 1, failed: 1, records: 15 });

    assert.deepEqual(sourceStatusCopy({ status: 'ok', recordCount: 12 }), { key: 'sourceRecords', records: 12 });
    assert.deepEqual(sourceStatusCopy({ status: 'no_data' }), { key: 'sourceNoRecords' });
    assert.deepEqual(sourceStatusCopy({ status: 'failed' }), { key: 'sourceUnreadable' });
    assert.equal(sourceStatusCopy(undefined), null);
    assert.equal(sourceStatusTone({ status: 'failed' }), 'is-red');
    assert.equal(sourceStatusTone({ status: 'no_data' }), 'is-grey');
    assert.equal(sourceStatusTone({ status: 'ok' }), 'is-green');
});

test('sessions and lesson checks are counted in sessions and checks, never "0 records"', () => {
    assert.deepEqual(
        sourceStatusCopy(
            { status: 'ok', recordCount: 0, metrics: { sessionsAnswered: 0, sessionsAvailable: 4 } },
            'liveLessons'
        ),
        { key: 'sourceLiveSessions', params: { answered: 0, sessions: 4 } }
    );
    assert.deepEqual(
        sourceStatusCopy(
            { status: 'ok', recordCount: 3, metrics: { checksRun: 5, checksSubmitted: 3 } },
            'classwork'
        ),
        { key: 'sourceLessonChecks', params: { completed: 3, checks: 5 } }
    );

    // A source without its counted metrics keeps the plain record copy.
    assert.deepEqual(
        sourceStatusCopy({ status: 'ok', recordCount: 2 }, 'liveLessons'),
        { key: 'sourceRecords', records: 2 }
    );
    assert.deepEqual(
        sourceStatusCopy({ status: 'ok', recordCount: 2 }, 'classwork'),
        { key: 'sourceRecords', records: 2 }
    );
    // Zero sessions stay "no records in this period" — nothing ran at all.
    assert.deepEqual(
        sourceStatusCopy({ status: 'no_data', recordCount: 0 }, 'liveLessons'),
        { key: 'sourceNoRecords' }
    );

    assert.deepEqual(
        sourceStatusParams({ key: 'sourceLiveSessions', params: { answered: 0, sessions: 4 } }),
        { answered: 0, sessions: 4 }
    );
    assert.deepEqual(sourceStatusParams({ key: 'sourceRecords', records: 12 }), { records: 12, count: 12 });
    assert.deepEqual(sourceStatusParams({ key: 'sourceUnreadable' }), {});
});

test('recipient roles match the server contact types, and a teacher-only send is refused', () => {
    assert.deepEqual(RECIPIENT_ROLES.map((r) => r.key), ['student', 'mother', 'father', 'guardian', 'teacher']);
    assert.deepEqual(RECIPIENT_ROLES.map((r) => r.labelKey), [
        'recipient.student', 'recipient.mother', 'recipient.father', 'recipient.guardian', 'recipient.teacher'
    ]);

    assert.equal(hasFamilyRecipient({ student: false, mother: false, father: false, guardian: false, teacher: true }), false);
    assert.equal(hasFamilyRecipient({ student: false, mother: true, father: false, guardian: false, teacher: false }), true);
    assert.equal(hasFamilyRecipient({ student: true, mother: false, father: false, guardian: false, teacher: false }), true);
});
