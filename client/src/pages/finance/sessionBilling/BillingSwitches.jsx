import React, { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import api from '../../../config/api';
import { Badge, Skeleton, Toggle } from './ui';
import { niceDate } from './utils';
import { switchCardState } from './switchState';

const CLASS_CHOICES = [
    { value: 'on', label: 'On' },
    { value: 'off', label: 'Off' },
    { value: 'default', label: 'School default' }
];

/**
 * Turn session billing on or off. Admins see the school switch and every
 * class; teachers see only their own classes.
 */
const BillingSwitches = ({ onChanged, compact = false }) => {
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState('');

    const load = useCallback(async () => {
        setLoading(true);
        setError('');
        try {
            const response = await api.get('/finance/billing/switches');
            setData(response.data?.data || null);
        } catch (err) {
            setError(err.response?.data?.message || 'Could not load the billing switches.');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => { load(); }, [load]);

    const setSchool = async (patch, key) => {
        setBusy(key);
        try {
            const response = await api.put('/finance/billing/switches/school', patch);
            setData(response.data?.data || data);
            if (patch.billingEnabled !== undefined) {
                toast.success(patch.billingEnabled ? 'Session billing is on for the school.' : 'Session billing is off for the school.');
            } else if (patch.autoChargeLiveLessons !== undefined) {
                toast.success(patch.autoChargeLiveLessons
                    ? 'Live lessons are charged automatically when they end.'
                    : 'Live lessons are no longer charged automatically. Logged lesson time is still charged.');
            } else {
                toast.success('Saved.');
            }
            onChanged?.();
        } catch (err) {
            toast.error(err.response?.data?.message || 'Could not change the school switch.');
        } finally {
            setBusy('');
        }
    };

    const setClass = async (klass, setting) => {
        if (klass.classSetting === setting) return;
        setBusy(klass.id);
        try {
            const response = await api.put(`/finance/billing/switches/classes/${klass.id}`, { setting });
            setData(response.data?.data || data);
            toast.success(setting === 'default'
                ? `${klass.name} follows the school default.`
                : `Billing is ${setting} for ${klass.name}.`);
            onChanged?.();
        } catch (err) {
            toast.error(err.response?.data?.message || 'Could not change billing for this class.');
        } finally {
            setBusy('');
        }
    };

    if (loading && !data) return <Skeleton rows={4} />;
    if (error) return <div className="finance-error">{error}</div>;
    if (!data) return null;

    const card = switchCardState(data);
    const schoolOff = !card.billingOn;

    return (
        <div className={`sb-switches ${compact ? 'is-compact' : ''}`}>
            {data.canManageSchool ? (
                <section className="sb-card">
                    <header className="sb-card-head">
                        <div>
                            <span className="sb-eyebrow">Whole school</span>
                            <h3>Session billing</h3>
                        </div>
                        <Badge tone={schoolOff ? 'danger' : 'good'}>{schoolOff ? 'Off' : 'On'}</Badge>
                    </header>
                    <div className="sb-toggle-stack">
                        <Toggle
                            label="Charge for live lessons"
                            hint="The main switch. When off, nothing is charged: ended live lessons are not charged and teachers cannot log lesson time by hand. Past charges, payments and statements stay as they are."
                            checked={!schoolOff}
                            onChange={(value) => busy ? null : setSchool({ billingEnabled: value }, 'school')}
                        />
                        <Toggle
                            label="Charge automatically when a live lesson ends"
                            hint={card.autoToggleHint}
                            checked={card.autoOn}
                            disabled={card.autoToggleDisabled || Boolean(busy)}
                            onChange={(value) => setSchool({ autoChargeLiveLessons: value }, 'auto')}
                        />
                        <Toggle
                            label="Bill classes unless a teacher turns them off"
                            hint="When off, only classes switched on below are billed. Useful when most classes are ordinary school lessons."
                            checked={data.billNewClasses}
                            onChange={(value) => busy ? null : setSchool({ billNewClasses: value }, 'default')}
                        />
                    </div>
                    {data.maxBillableMinutes > 0 && (
                        <p className="sb-card-note">
                            A live lesson is charged at most {data.maxBillableMinutes} minutes. Longer lessons go to the
                            review queue. You can change this under Time rules.
                        </p>
                    )}
                </section>
            ) : (card.schoolOffNote || card.teacherNote) ? (
                <p className="sb-switch-banner" role="note">{card.schoolOffNote || card.teacherNote}</p>
            ) : null}

            <section className="sb-card">
                <header className="sb-card-head">
                    <div>
                        <span className="sb-eyebrow">{data.canManageSchool ? 'Every class' : 'Your classes'}</span>
                        <h3>Bill lessons by class</h3>
                    </div>
                </header>
                {data.classes.length === 0 ? (
                    <p className="sb-card-note">No classes to show.</p>
                ) : (
                    <ul className="sb-switch-list">
                        {data.classes.map((klass) => (
                            <li key={klass.id}>
                                <div className="sb-switch-name">
                                    <strong>{klass.name}</strong>
                                    <small>
                                        {klass.billingOn ? 'Lessons are billed' : 'Lessons are not billed'}
                                        {klass.classSetting === 'default' ? ' (school default)' : ''}
                                        {klass.updatedByName && klass.classSetting !== 'default'
                                            ? ` · ${klass.updatedByName}, ${niceDate(klass.updatedAt)}`
                                            : ''}
                                    </small>
                                </div>
                                <div className="sb-segmented sb-switch-choice" role="radiogroup" aria-label={`Billing for ${klass.name}`}>
                                    {CLASS_CHOICES.map((choice) => (
                                        <button
                                            key={choice.value}
                                            type="button"
                                            role="radio"
                                            aria-checked={klass.classSetting === choice.value}
                                            className={klass.classSetting === choice.value ? 'is-active' : ''}
                                            disabled={busy === klass.id}
                                            onClick={() => setClass(klass, choice.value)}
                                        >
                                            {choice.label}
                                        </button>
                                    ))}
                                </div>
                            </li>
                        ))}
                    </ul>
                )}
                {schoolOff && data.canManageSchool && (
                    <p className="sb-card-note">The school switch is off, so no class is billed right now.</p>
                )}
            </section>
        </div>
    );
};

export default BillingSwitches;
