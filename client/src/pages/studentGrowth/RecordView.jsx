import { useCallback, useState } from 'react';
import { useSelector } from 'react-redux';
import { studentGrowthApi } from '../../api/studentGrowthApi';
import { selectUser } from '../../store/slices/authSlice';
import '../plp/PLP.css';
import PlpProgressEmailPanel from '../plp/PlpProgressEmailPanel';
import { useDates, useGrowth, useGrowthText, useRecordName, useRun } from './growthHooks';
import { Buttons } from './GoalForms';
import { Field, Loaded, MoreMenu, Picker } from './parts';
import { recordTheme } from './utils/growthRules';

const MONTHS = Array.from({ length: 12 }, (_, index) => index + 1);
const roundId = (record) => String(record.cycle?._id || record.cycle || '');

/** A part that loads only when someone opens it. */
const Part = ({ title, startsOpen = false, children }) => {
    const [open, setOpen] = useState(startsOpen);
    return (
        <details className="sg-card is-small sg-details is-part" open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
            <summary>{title}</summary>
            {open && children()}
        </details>
    );
};

/** Starts one round for this student. The Students tab starts it for the class. */
export const StartRecord = ({ scope, classroom, student, traits, rounds, onDone, onCancel }) => {
    const { t } = useGrowthText();
    const open = rounds.filter((row) => row.status === 'published');
    const [cycleId, setCycleId] = useState(open[0]?._id || '');
    const [traitId, setTraitId] = useState('');
    const { busy, error, run } = useRun();
    const start = (event) => {
        event.preventDefault();
        run(async () => {
            const round = open.find((row) => row._id === cycleId);
            const record = await studentGrowthApi.startRecord({
                academicYear: scope.academicYear, cycleId, classId: classroom.id, studentId: student.id,
                theme: recordTheme({ traitId, round, traits }), ...(traitId ? { focusTrait: traitId } : {})
            });
            onDone(record._id);
        });
    };
    if (!open.length) return <div className="sg-card sg-message"><p>{t('record.noRounds')}</p></div>;
    return (
        <form className="sg-card is-small" aria-label={t('record.start')} onSubmit={start}>
            <h2>{t('record.start')}</h2>
            <div className="sg-row">
                <Picker label={t('record.round')} value={cycleId} onChange={setCycleId} options={open.map((row) => [row._id, row.title])} />
                <Picker label={t('record.trait')} value={traitId} onChange={setTraitId} options={[['', t('record.noTrait')], ...traits.map((row) => [row._id, row.name])]} />
            </div>
            {error && <p role="alert" className="sg-error">{error}</p>}
            <Buttons busy={busy} save="record.startIt" onCancel={onCancel} />
        </form>
    );
};

const RoundAndMonth = ({ record, rounds, onSaved }) => {
    const { t } = useGrowthText();
    const { monthName } = useDates();
    const [cycleId, setCycleId] = useState(roundId(record));
    const [month, setMonth] = useState(String(record.month));
    const { busy, error, run } = useRun();
    const choices = rounds.filter((row) => row.status === 'published' || row._id === roundId(record));
    const isSame = cycleId === roundId(record) && month === String(record.month);
    // Sending the same round again would be refused once that round is closed.
    const save = (event) => {
        event.preventDefault();
        run(async () => {
            await studentGrowthApi.updateRecord(record._id, { month: Number(month), ...(cycleId === roundId(record) ? {} : { cycleId: cycleId || null }) });
            onSaved();
        });
    };
    return (
        <form className="sg-row" aria-label={t('record.roundAndMonth')} onSubmit={save}>
            <Picker label={t('record.round')} value={cycleId} onChange={setCycleId} options={[['', t('record.noRound')], ...choices.map((row) => [row._id, row.title])]} />
            <Picker label={t('record.monthName')} value={month} onChange={setMonth} options={MONTHS.map((key) => [String(key), monthName(key)])} />
            <button type="submit" className="sg-button" disabled={busy || isSame}>{t(busy ? 'saving' : 'save')}</button>
            {error && <p role="alert" className="sg-error">{error}</p>}
        </form>
    );
};

const Unlock = ({ record, onSaved, onCancel }) => {
    const { t } = useGrowthText();
    const [reason, setReason] = useState('');
    const { busy, error, run } = useRun();
    return (
        <form className="sg-edit" onSubmit={(event) => { event.preventDefault(); run(async () => { await studentGrowthApi.unlockRecord(record._id, reason.trim()); onSaved(); }); }}>
            <Field label={t('record.unlockWhy')} value={reason} maxLength={500} required autoFocus onChange={(event) => setReason(event.target.value)} />
            {error && <p role="alert" className="sg-error">{error}</p>}
            <Buttons busy={busy} save="record.unlock" onCancel={onCancel} />
        </form>
    );
};

const Scores = ({ record, canWrite, onSaved }) => {
    const { t } = useGrowthText();
    const load = useCallback((signal) => studentGrowthApi.scores(record._id, signal), [record._id]);
    const page = useGrowth(load);
    const { busy, error, run } = useRun();
    const isReady = ({ suggestion }) => suggestion?.suggestedScore != null && suggestion.evidenceCount > 0;
    const save = (rows) => run(async () => {
        await studentGrowthApi.updateRecord(record._id, {
            traitScoreEntries: Object.fromEntries(rows.filter(isReady).map(({ trait, suggestion }) => [trait._id, {
                score: Number(suggestion.suggestedScore), scoreSource: 'ai_suggested', aiSuggestedScore: suggestion.suggestedScore, overrideReason: ''
            }]))
        });
        onSaved();
        page.reload();
    });
    return (
        <Loaded state={page} empty={page.data?.traits.length === 0 ? t('settings.noTraits') : ''}>
            {({ traits }) => (
                <>
                    <p className="sg-muted">{t('scores.help')}</p>
                    <div className="sg-table">
                        <table>
                            <thead><tr>{['trait', 'notes', 'suggested', 'saved'].map((key) => <th key={key} scope="col">{t(`scores.${key}`)}</th>)}</tr></thead>
                            <tbody>
                                {traits.map(({ trait, suggestion, saved }) => (
                                    <tr key={trait._id}>
                                        <th scope="row"><strong>{trait.name}</strong>{suggestion?.evidenceCount > 0 && suggestion.rationale && <span className="sg-small sg-block" dir="auto">{suggestion.rationale}</span>}</th>
                                        <td data-label={t('scores.notes')}>{suggestion?.evidenceCount || 0}</td>
                                        <td data-label={t('scores.suggested')}>
                                            {suggestion?.suggestedScore ?? t('scores.nothing')}
                                            {suggestion?.evidenceCount > 0 && suggestion.confidence && <span className="sg-small sg-block">{t(`scores.sure.${suggestion.confidence}`, { defaultValue: '' })}</span>}
                                        </td>
                                        <td data-label={t('scores.saved')}>{saved?.score ?? t('scores.nothing')}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                    {error && <p role="alert" className="sg-error">{error}</p>}
                    {canWrite && (traits.some(isReady)
                        ? <div><button type="button" className="sg-button is-main" disabled={busy} onClick={() => save(traits)}>{t(busy ? 'saving' : 'scores.save')}</button></div>
                        : <p className="sg-muted">{t('scores.needNotes')}</p>)}
                </>
            )}
        </Loaded>
    );
};

const Timeline = ({ recordId, canAdd }) => {
    const { t } = useGrowthText();
    const { day, time } = useDates();
    const load = useCallback((signal) => studentGrowthApi.timeline(recordId, signal), [recordId]);
    const page = useGrowth(load);
    const [note, setNote] = useState('');
    const { busy, error, run } = useRun();
    const add = async (event) => {
        event.preventDefault();
        if (await run(() => studentGrowthApi.addSupervisorNote(recordId, note.trim()))) { setNote(''); page.reload(); }
    };
    const status = (value) => t([`goalStates.${value}`, `taskStatuses.${value}`], { defaultValue: '' });
    const words = ({ note: text, feedback, completionNote, comment, title }) => [title, text, feedback, completionNote, comment].filter(Boolean);
    return (
        <>
            {canAdd && (
                <form className="sg-field" onSubmit={add}>
                    <Field long label={t('record.supervisorNote')} hint={t('record.supervisorHint')} maxLength={1000} required value={note} onChange={(event) => setNote(event.target.value)} />
                    {error && <p role="alert" className="sg-error">{error}</p>}
                    <div><button type="submit" className="sg-button is-main" disabled={busy || !note.trim()}>{t(busy ? 'saving' : 'record.addNote')}</button></div>
                </form>
            )}
            <Loaded state={page} empty={page.data?.length === 0 ? t('record.noTimeline') : ''}>
                {(rows) => (
                    <ul className="sg-plain-list is-lined">
                        {rows.map((row) => (
                            <li key={row._id}>
                                <div className="sg-between is-top"><strong>{t(`actions.${row.actionType}`)}</strong><span className="sg-small">{day(row.createdAt)}{t('comma')}{time(row.createdAt)}</span></div>
                                {words(row.payload || {}).map((text, index) => <p key={index} dir="auto">{text}</p>)}
                                <p className="sg-small">
                                    {[[row.actor?.firstName, row.actor?.lastName].filter(Boolean).join(' '), row.payload?.to && row.payload.to !== row.payload.from && t('record.nowIs', { status: status(row.payload.to) })].filter(Boolean).join('. ')}
                                </p>
                            </li>
                        ))}
                    </ul>
                )}
            </Loaded>
        </>
    );
};

const Record = ({ recordId, scope, rounds, opensEmail, onChanged, onDeleted }) => {
    const { t } = useGrowthText();
    const { fullDay, monthName } = useDates();
    const user = useSelector(selectUser);
    const load = useCallback((signal) => studentGrowthApi.record(recordId, signal), [recordId]);
    const page = useGrowth(load);
    const [unlocking, setUnlocking] = useState(false);
    const { busy, error, run } = useRun();
    const saved = () => { setUnlocking(false); page.reload(); onChanged(); };
    return (
        <Loaded state={page}>
            {(record) => {
                const canWrite = scope.canWritePlp && record.status !== 'locked';
                const removeRecord = () => {
                    if (window.confirm(t('record.deleteAsk'))) run(async () => { await studentGrowthApi.deleteRecord(recordId); onDeleted(); });
                };
                const facts = [
                    ['record.monthName', monthName(record.month)],
                    ['record.trait', record.focusTrait?.name],
                    ['record.teacher', [record.teacher?.firstName, record.teacher?.lastName].filter(Boolean).join(' ')],
                    ['record.score', `${Number(record.weightedScore || 0).toFixed(1)} / 5`],
                    ['record.level', t(`recordLevels.${record.level}`, { defaultValue: record.level })],
                    ['record.sentOn', record.submittedAt && fullDay(record.submittedAt)]
                ].filter(([, text]) => text);
                return (
                    <>
                        <section className="sg-card" aria-label={t('record.round')} aria-busy={busy}>
                            <div className="sg-between">
                                <div className="sg-row is-tight">
                                    <h2>{record.cycle?.title || t('record.noRound')}</h2>
                                    <span className={`sg-pill is-${{ in_progress: 'sent', submitted: 'done' }[record.status] || 'todo'}`}>{t(`recordStates.${record.status}`)}</span>
                                </div>
                                <div className="sg-row">
                                    {canWrite && record.status === 'in_progress' && (
                                        <button type="button" className="sg-button is-main" disabled={busy} onClick={() => run(async () => { await studentGrowthApi.submitRecord(recordId); saved(); })}>{t('record.submit')}</button>
                                    )}
                                    {user?.role === 'admin' && record.status === 'locked' && <button type="button" className="sg-button" onClick={() => setUnlocking(true)}>{t('record.unlock')}</button>}
                                    <MoreMenu label={t('record.more')} items={[
                                        { key: 'word', text: t('record.word'), onClick: () => run(() => studentGrowthApi.recordWord(recordId)) },
                                        canWrite && { key: 'delete', text: t('record.delete'), danger: true, onClick: removeRecord }
                                    ]} />
                                </div>
                            </div>
                            <dl className="sg-facts is-wide">{facts.map(([key, text]) => <div key={key}><dt>{t(key)}</dt><dd dir="auto">{text}</dd></div>)}</dl>
                            {unlocking && <Unlock record={record} onSaved={saved} onCancel={() => setUnlocking(false)} />}
                            {canWrite && <RoundAndMonth key={`${roundId(record)}-${record.month}`} record={record} rounds={rounds.filter((row) => row.academicYear === record.academicYear)} onSaved={saved} />}
                            {error && <p role="alert" className="sg-error">{error}</p>}
                        </section>
                        <Part title={t('scores.title')}>{() => <Scores record={record} canWrite={canWrite} onSaved={saved} />}</Part>
                        <Part title={t('record.timeline')} startsOpen={user?.role === 'department_principal'}>{() => <Timeline recordId={recordId} canAdd={user?.role === 'department_principal'} />}</Part>
                        {canWrite && <Part title={t('record.email')} startsOpen={opensEmail}>{() => <PlpProgressEmailPanel recordId={recordId} />}</Part>}
                    </>
                );
            }}
        </Loaded>
    );
};

/** The rounds of one student: the record itself, its scores, its story and the family email. */
export default function RecordView({ scope, classroom, data, traits, pickedId, opensEmail, onPick, reload }) {
    const { t } = useGrowthText();
    const recordName = useRecordName(scope.academicYear);
    const loadRounds = useCallback((signal) => studentGrowthApi.rounds(undefined, signal), []);
    const rounds = useGrowth(loadRounds);
    const [starting, setStarting] = useState(false);
    const { records } = data;
    const record = records.find((row) => row.id === pickedId) || records[0];
    const thisYear = (rounds.data || []).filter((row) => row.academicYear === scope.academicYear);
    const canStart = scope.canWritePlp && !starting;
    const started = (id) => { setStarting(false); onPick(id); reload(); };
    return (
        <>
            {(records.length > 1 || (canStart && record)) && (
                <div className="sg-between">
                    {records.length > 1 ? <Picker label={t('record.round')} value={record.id} onChange={onPick} options={records.map((row) => [row.id, recordName(row)])} /> : <span />}
                    {canStart && <button type="button" className="sg-button" onClick={() => setStarting(true)}>{t('record.start')}</button>}
                </div>
            )}
            {starting && <Loaded state={rounds}>{() => <StartRecord scope={scope} classroom={classroom} student={data.student} traits={traits} rounds={thisYear} onDone={started} onCancel={() => setStarting(false)} />}</Loaded>}
            {!record && !starting && (
                <div className="sg-card sg-message">
                    <p>{t('record.none')}</p>
                    {canStart && <button type="button" className="sg-button is-main" onClick={() => setStarting(true)}>{t('record.start')}</button>}
                </div>
            )}
            {record && <Record key={record.id} recordId={record.id} scope={scope} rounds={rounds.data || []} opensEmail={opensEmail} onChanged={reload} onDeleted={() => { onPick(''); reload(); }} />}
        </>
    );
}
