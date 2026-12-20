import React, { useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import api from '../../../config/api';
import { Modal } from './ui';
import { money, niceDate } from './utils';

// Mirrors repriceChargeEdit on the server so staff see the new charge before
// saving. The server works the final figure out again; this is a preview.
const previewAmount = (charge, minutes) => {
    const billed = Number(minutes);
    if (!Number.isFinite(billed) || billed <= 0) return null;
    const oldMinutes = Number(charge.minutes) || 0;
    const covered = Math.min(billed, Number(charge.packageCoveredMinutes) || 0);
    const grossRate = oldMinutes > 0 && Number(charge.grossAmount) > 0
        ? (Number(charge.grossAmount) / oldMinutes) * 60
        : Number(charge.hourlyRate) || 0;
    const normalRate = charge.rateSource !== 'package' && Number(charge.hourlyRate) > 0
        ? Number(charge.hourlyRate)
        : grossRate;
    let packageRate = 0;
    const oldCovered = Number(charge.packageCoveredMinutes) || 0;
    if (oldCovered > 0) {
        const paidPart = (Math.max(0, oldMinutes - oldCovered) / 60) * normalRate;
        packageRate = Math.max(0, ((Number(charge.amount) - paidPart) / oldCovered) * 60);
    }
    const amount = (covered / 60) * packageRate + ((billed - covered) / 60) * normalRate;
    return Math.round(amount * 100) / 100;
};

/** Correct the minutes (and, if needed, the charge) of a lesson already billed. */
export const EditChargeModal = ({ charge, currency = 'USD', onClose, onSaved }) => {
    const [minutes, setMinutes] = useState('');
    const [amount, setAmount] = useState('');
    const [reason, setReason] = useState('');
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        if (!charge) return;
        setMinutes(String(Math.round(Number(charge.minutes) || 0)));
        setAmount('');
        setReason('');
    }, [charge]);

    const estimate = useMemo(() => (charge ? previewAmount(charge, minutes) : null), [charge, minutes]);
    const minutesValue = Number(minutes);
    const minutesValid = Number.isFinite(minutesValue) && minutesValue > 0 && minutesValue <= 600;
    const amountValid = amount === '' || (Number.isFinite(Number(amount)) && Number(amount) > 0);
    const canSave = Boolean(charge) && minutesValid && amountValid && reason.trim() && !saving;

    const save = async () => {
        if (!canSave) return;
        setSaving(true);
        try {
            const response = await api.patch(`/finance/billing/lessons/${charge.id}`, {
                minutes: minutesValue,
                ...(amount !== '' ? { amount: Number(amount) } : {}),
                reason: reason.trim()
            });
            toast.success('Lesson corrected. The balance has been updated.');
            onSaved?.(response.data?.data?.entry);
        } catch (err) {
            toast.error(err.response?.data?.message || 'Could not correct this lesson.');
        } finally {
            setSaving(false);
        }
    };

    return (
        <Modal
            open={Boolean(charge)}
            title="Correct this lesson"
            eyebrow="Edit charge"
            onClose={onClose}
            footer={(
                <>
                    <button className="btn-secondary" onClick={onClose}>Cancel</button>
                    <button className="btn-primary" onClick={save} disabled={!canSave}>
                        {saving ? 'Saving…' : 'Save correction'}
                    </button>
                </>
            )}
        >
            {charge && (
                <div className="sb-void">
                    <p>
                        Change the minutes to how long the lesson really ran. The charge is worked out again at the
                        rate this lesson was billed at, and the student's balance updates straight away. The old
                        figures, your name and the reason are kept with the lesson.
                    </p>
                    <div className="sb-void-summary">
                        <span>{charge.studentName || 'Student'}</span>
                        <strong>{Math.round(Number(charge.minutes) || 0)} min · {money(charge.amount, currency)}</strong>
                        <small>{charge.sessionTitle || charge.className || 'Lesson'} · {niceDate(charge.occurredAt, true)}</small>
                    </div>
                    <label className="sb-field">
                        <span>Minutes the lesson really ran</span>
                        <input
                            type="number"
                            min="1"
                            max="600"
                            step="1"
                            inputMode="numeric"
                            value={minutes}
                            onChange={(event) => setMinutes(event.target.value)}
                        />
                        {!minutesValid && minutes !== '' && (
                            <small>Enter between 1 and 600 minutes. To remove the lesson, void it instead.</small>
                        )}
                    </label>
                    <label className="sb-field">
                        <span>Charge (optional)</span>
                        <input
                            type="number"
                            min="0.01"
                            step="0.01"
                            inputMode="decimal"
                            value={amount}
                            placeholder={estimate !== null ? String(estimate) : ''}
                            onChange={(event) => setAmount(event.target.value)}
                        />
                        <small>
                            {estimate !== null
                                ? `Leave empty to charge about ${money(estimate, currency)} for ${Math.round(minutesValue)} min.`
                                : 'Leave empty to work it out from the minutes.'}
                        </small>
                    </label>
                    <label className="sb-field">
                        <span>Reason</span>
                        <textarea
                            rows={3}
                            value={reason}
                            onChange={(event) => setReason(event.target.value)}
                            maxLength={300}
                            placeholder="For example: the lesson was left open after class."
                        />
                    </label>
                </div>
            )}
        </Modal>
    );
};

/** Void a lesson charge so it no longer counts toward the balance. */
export const VoidChargeModal = ({ charge, currency = 'USD', onClose, onSaved }) => {
    const [reason, setReason] = useState('');
    const [saving, setSaving] = useState(false);

    useEffect(() => { if (charge) setReason(''); }, [charge]);

    const confirm = async () => {
        if (!charge || !reason.trim()) return;
        setSaving(true);
        try {
            const response = await api.post(`/finance/billing/lessons/${charge.id}/void`, { reason: reason.trim() });
            toast.success('Lesson voided. The balance has been updated.');
            onSaved?.(response.data?.data?.entry);
        } catch (err) {
            toast.error(err.response?.data?.message || 'Could not void this lesson.');
        } finally {
            setSaving(false);
        }
    };

    return (
        <Modal
            open={Boolean(charge)}
            title="Void this lesson"
            eyebrow="Remove charge"
            onClose={onClose}
            footer={(
                <>
                    <button className="btn-secondary" onClick={onClose}>Cancel</button>
                    <button className="btn-danger" onClick={confirm} disabled={saving || !reason.trim()}>
                        {saving ? 'Voiding…' : 'Void lesson'}
                    </button>
                </>
            )}
        >
            {charge && (
                <div className="sb-void">
                    <p>
                        Voiding keeps the lesson in the ledger for the record but takes its charge off the balance.
                        Package minutes it used go back to the package.
                    </p>
                    <div className="sb-void-summary">
                        <span>{charge.studentName || 'Student'}</span>
                        <strong>{Math.round(Number(charge.minutes) || 0)} min · {money(charge.amount, currency)}</strong>
                        <small>{charge.sessionTitle || charge.className || 'Lesson'} · {niceDate(charge.occurredAt, true)}</small>
                    </div>
                    <label className="sb-field">
                        <span>Reason</span>
                        <textarea
                            rows={3}
                            value={reason}
                            onChange={(event) => setReason(event.target.value)}
                            maxLength={300}
                            placeholder="Why is this lesson being voided?"
                        />
                    </label>
                </div>
            )}
        </Modal>
    );
};

/** The list of corrections made to a charge, newest first. */
export const ChargeEditHistory = ({ edits = [], currency = 'USD' }) => {
    if (!edits.length) return null;
    return (
        <div className="sb-edit-history">
            <span className="sb-eyebrow">Corrections</span>
            <ul>
                {[...edits].reverse().map((edit, index) => (
                    <li key={`${edit.at}-${index}`}>
                        <strong>
                            {Math.round(edit.before.minutes)} min · {money(edit.before.amount, currency)}
                            {' → '}
                            {Math.round(edit.after.minutes)} min · {money(edit.after.amount, currency)}
                        </strong>
                        <small>
                            {edit.byName || 'Staff'} · {niceDate(edit.at, true)}
                            {edit.amountOverridden ? ' · charge typed in' : ''}
                        </small>
                        {edit.reason && <p>{edit.reason}</p>}
                    </li>
                ))}
            </ul>
        </div>
    );
};
