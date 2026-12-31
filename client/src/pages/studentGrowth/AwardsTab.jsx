import { useCallback, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { HiOutlineStar } from 'react-icons/hi2';
import { studentGrowthApi } from '../../api/studentGrowthApi';
import { errorText, useDates, useGrowth, useGrowthText } from './growthHooks';
import { Avatar, Loaded, Picker } from './parts';
import { isFocusTrait, newKey } from './utils/growthRules';

const RANGES = ['year', 'semester_1', 'semester_2', 'month'];

const Decision = ({ row, traitId, canDecide, onSaved }) => {
    const { t } = useGrowthText();
    const { day } = useDates();
    const newest = row.awards[0] || null;
    const [mode, setMode] = useState('');
    const [reason, setReason] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const key = useRef(newKey());
    const decide = async (decision) => {
        if (decision === 'not_selected' && !reason.trim()) return setError(t('awards.why'));
        setBusy(true);
        setError('');
        try {
            await studentGrowthApi.saveAward({
                classId: row.classId, studentId: row.id, traitId, decision,
                ...(decision === 'not_selected' ? { reason: reason.trim() } : {}),
                ...(mode === 'change' || mode === 'reason-change' ? { awardId: newest.id } : {}),
                requestKey: key.current
            });
            key.current = newKey();
            setMode('');
            setReason('');
            onSaved();
        } catch (failure) {
            setError(errorText(failure, t));
        } finally {
            setBusy(false);
        }
        return undefined;
    };
    const asking = mode.startsWith('reason');
    return (
        <div className="sg-row">
            {newest && !mode && (
                <>
                    <span className={`sg-pill is-${newest.decision === 'selected' ? 'done' : 'todo'}`}>
                        {newest.decision === 'selected' ? t('awards.given', { date: day(newest.decidedAt) }) : t('awards.notNow', { reason: newest.reason })}
                    </span>
                    {canDecide && <button type="button" className="sg-button" aria-label={t('awards.changeFor', { name: row.name })} onClick={() => setMode('change')}>{t('change')}</button>}
                    {canDecide && newest.decision === 'selected' && <button type="button" className="sg-button is-plain" onClick={() => setMode('again')}>{t('awards.again')}</button>}
                </>
            )}
            {canDecide && !asking && (!newest || mode) && (
                <>
                    <button type="button" className="sg-button is-main" disabled={busy} onClick={() => decide('selected')}><HiOutlineStar size={18} aria-hidden="true" />{t('awards.give')}</button>
                    <button type="button" className="sg-button" disabled={busy} onClick={() => setMode(mode === 'change' ? 'reason-change' : 'reason')}>{t('notNow')}</button>
                    {mode && <button type="button" className="sg-button is-plain" onClick={() => setMode('')}>{t('cancel')}</button>}
                </>
            )}
            {asking && (
                <form className="sg-row" onSubmit={(event) => { event.preventDefault(); decide('not_selected'); }}>
                    <input className="sg-input sg-grow" autoFocus maxLength={500} aria-label={t('awards.why')} placeholder={t('awards.why')} value={reason} onChange={(event) => setReason(event.target.value)} />
                    <button type="submit" className="sg-button is-main" disabled={busy}>{t('save')}</button>
                    <button type="button" className="sg-button is-plain" onClick={() => setMode('')}>{t('cancel')}</button>
                </form>
            )}
            {error && <p role="alert" className="sg-error">{error}</p>}
        </div>
    );
};

export default function AwardsTab({ traits, classId, studentLink }) {
    const { t, i18n } = useGrowthText();
    const { day } = useDates();
    const [picked, setPicked] = useState('');
    const [range, setRange] = useState('year');
    const traitId = picked || traits[0]?._id || '';
    const load = useCallback((signal) => (traitId
        ? studentGrowthApi.awards({ traitId, range, ...(classId ? { classId } : {}) }, signal)
        : Promise.resolve({ students: [], earlier: [] })), [traitId, range, classId]);
    const page = useGrowth(load);
    const monthName = (month) => new Date(2026, month - 1, 1).toLocaleDateString(i18n.language, { month: 'long' });
    return (
        <>
            <div className="sg-row" role="group" aria-label={t('filters')}>
                <Picker label={t('columns.trait')} value={traitId} onChange={setPicked} options={traits.map((row) => [row._id, isFocusTrait(row) ? t('focusTrait', { name: row.name }) : row.name])} />
                <Picker label={t('awards.time')} value={range} onChange={setRange} options={RANGES.map((key) => [key, t(`ranges.${key}`)])} />
            </div>
            <Loaded state={page}>
                {(data) => (
                    <>
                        {data.students.length === 0 ? <div className="sg-card sg-message"><p>{t(traits.length ? 'awards.none' : 'awards.noTraits')}</p></div> : (
                            <div className="sg-card sg-table">
                                <table>
                                    <thead><tr>{['student', 'traitNotes', 'newest', 'award'].map((key) => <th key={key} scope="col">{t(`columns.${key}`)}</th>)}</tr></thead>
                                    <tbody>
                                        {data.students.map((row) => (
                                            <tr key={row.id}>
                                                <th scope="row"><span className="sg-name"><Avatar name={row.name} /><span><Link to={studentLink(row.id, '', row.classId)}>{row.name}</Link>{!classId && <span className="sg-small sg-block">{row.className}</span>}</span></span></th>
                                                <td data-label={t('columns.traitNotes')}><strong className="sg-count">{row.noteCount}</strong></td>
                                                <td data-label={t('columns.newest')}>{row.lastNoteAt ? <><span dir="auto">{row.lastNote}</span><span className="sg-small sg-block">{day(row.lastNoteAt)}</span></> : <span className="sg-muted">{t('awards.noNote')}</span>}</td>
                                                <td data-label={t('columns.award')}><Decision key={`${data.trait.id}-${row.awards[0]?.id}`} row={row} traitId={traitId} canDecide={data.canDecide} onSaved={page.reload} /></td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                        <p className="sg-muted">{t('awards.rule')}</p>
                        {data.earlier.length > 0 && (
                            <details className="sg-card is-small sg-details">
                                <summary>{t('awards.earlier', { count: data.earlier.length })}</summary>
                                <ul className="sg-plain-list">
                                    {data.earlier.map((row) => (
                                        <li key={row.id}><strong>{row.name}</strong>{t('comma')}{row.className}{t('comma')}{monthName(row.month)}. {row.decision === 'selected' ? t('awards.gave') : t('awards.notNow', { reason: row.reason })}</li>
                                    ))}
                                </ul>
                            </details>
                        )}
                    </>
                )}
            </Loaded>
        </>
    );
}
