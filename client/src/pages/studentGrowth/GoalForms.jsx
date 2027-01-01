import { useCallback, useState } from 'react';
import { HiOutlinePlus, HiOutlineXMark } from 'react-icons/hi2';
import { studentGrowthApi } from '../../api/studentGrowthApi';
import { useDates, useGrowth, useGrowthText, useWorkName } from './growthHooks';
import { Field, Picker } from './parts';
import { dayInput, daysFromNow, endOfDay, WORK_KINDS, workFromKey, workKey } from './utils/growthRules';

const dayOf = (value) => (value ? dayInput(new Date(value)) : '');
const MAX_STEPS = 10;
const TASK_STATUSES = ['assigned', 'in_progress', 'submitted_by_student', 'reviewed', 'completed', 'needs_revision'];

export const Buttons = ({ busy, onCancel, save }) => {
    const { t } = useGrowthText();
    return (
        <div className="sg-row">
            <button type="submit" className="sg-button is-main" disabled={busy}>{t(busy ? 'saving' : save || 'save')}</button>
            <button type="button" className="sg-button" onClick={onCancel}>{t('cancel')}</button>
        </div>
    );
};

const Steps = ({ steps, setSteps }) => {
    const { t } = useGrowthText();
    const [draft, setDraft] = useState('');
    const change = (index, part) => setSteps(steps.map((row, at) => (at === index ? { ...row, ...part } : row)));
    const add = () => {
        if (!draft.trim()) return;
        setSteps([...steps, { title: draft.trim(), status: 'pending', targetDate: null }]);
        setDraft('');
    };
    return (
        <div className="sg-field">
            <p className="sg-label">{t('goals.steps')}</p>
            {steps.length > 0 && (
                <ul className="sg-plain-list">
                    {steps.map((row, index) => (
                        <li key={index} className="sg-row is-tight">
                            <input className="sg-input sg-grow" dir="auto" maxLength={200} aria-label={t('goals.stepName', { number: index + 1 })} value={row.title} onChange={(event) => change(index, { title: event.target.value })} />
                            <input type="date" className="sg-input sg-date" aria-label={t('goals.stepDate', { number: index + 1 })} value={dayOf(row.targetDate)} onChange={(event) => change(index, { targetDate: endOfDay(event.target.value) })} />
                            <button type="button" className="sg-button is-icon is-plain" aria-label={t('goals.removeStep', { name: row.title })} onClick={() => setSteps(steps.filter((_, at) => at !== index))}><HiOutlineXMark size={18} aria-hidden="true" /></button>
                        </li>
                    ))}
                </ul>
            )}
            {steps.length < MAX_STEPS && (
                <div className="sg-row is-tight">
                    <input className="sg-input sg-grow" dir="auto" maxLength={200} aria-label={t('goals.newStep')} placeholder={t('goals.newStep')} value={draft}
                        onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); add(); } }} />
                    <button type="button" className="sg-button" disabled={!draft.trim()} onClick={add}><HiOutlinePlus size={18} aria-hidden="true" />{t('add')}</button>
                </div>
            )}
        </div>
    );
};

/** Every part of a goal that the card does not show. */
export const GoalEditor = ({ goal, busy, onSave, onCancel }) => {
    const { t } = useGrowthText();
    const [form, setForm] = useState({
        title: goal.title,
        description: goal.description,
        baselineNote: goal.startingPoint,
        successCriteria: goal.successCriteria,
        teacherProgressNote: goal.progressNote
    });
    const [target, setTarget] = useState(dayOf(goal.targetDate));
    const [check, setCheck] = useState(dayOf(goal.checkInDate));
    const [steps, setSteps] = useState(goal.milestones);
    const field = (key) => ({ value: form[key], onChange: (event) => setForm({ ...form, [key]: event.target.value }), maxLength: 2000 });
    // A day that was not touched keeps its own hour.
    const dateOf = (day, before) => (day === dayOf(before) ? before : endOfDay(day));
    const save = (event) => {
        event.preventDefault();
        onSave({
            ...form,
            title: form.title.trim(),
            targetDate: dateOf(target, goal.targetDate),
            checkInDate: dateOf(check, goal.checkInDate),
            milestones: steps.filter((row) => row.title.trim())
        });
    };
    return (
        <form className="sg-edit" aria-label={t('goals.edit')} onSubmit={save}>
            <Field label={t('goals.goal')} {...field('title')} maxLength={200} required autoFocus />
            <div className="sg-pair">
                <Field label={t('goals.target')} type="date" value={target} onChange={(event) => setTarget(event.target.value)} />
                <Field label={t('goals.checkOn')} type="date" value={check} onChange={(event) => setCheck(event.target.value)} />
            </div>
            <Field long label={t('goals.why')} {...field('description')} />
            <Field long label={t('goals.start')} hint={t('goals.startHint')} {...field('baselineNote')} />
            <Field long label={t('goals.success')} {...field('successCriteria')} />
            <Field long label={t('goals.progressNote')} hint={t('goals.progressHint')} {...field('teacherProgressNote')} />
            <Steps steps={steps} setSteps={setSteps} />
            <Buttons busy={busy} onCancel={onCancel} />
        </form>
    );
};

export const GoalReview = ({ goal, busy, onSave, onCancel }) => {
    const { t } = useGrowthText();
    const [outcome, setOutcome] = useState('continue');
    const [note, setNote] = useState('');
    const [check, setCheck] = useState(goal.check.due ? daysFromNow(14) : dayOf(goal.checkInDate));
    return (
        <form className="sg-edit" aria-label={t('goals.review')} onSubmit={(event) => { event.preventDefault(); onSave({ outcome, reviewNote: note, checkInDate: endOfDay(check) }); }}>
            <div className="sg-row">
                <Picker label={t('goals.outcome')} value={outcome} onChange={setOutcome} options={['continue', 'revise', 'complete'].map((key) => [key, t(`outcomes.${key}`)])} />
                {outcome !== 'complete' && (
                    <label className="sg-inline">{t('goals.checkOn')}<input type="date" className="sg-input sg-date" value={check} onChange={(event) => setCheck(event.target.value)} /></label>
                )}
            </div>
            <Field long label={t('goals.reviewNote')} hint={t('goals.reviewHint')} maxLength={2000} value={note} onChange={(event) => setNote(event.target.value)} />
            <Buttons busy={busy} onCancel={onCancel} />
        </form>
    );
};

/** The student's own spelling, reading, writing and Academic Excellence work. */
const WorkPicker = ({ goalId, value, current = null, onChange }) => {
    const { t } = useGrowthText();
    const { day } = useDates();
    const nameOf = useWorkName();
    const load = useCallback((signal) => studentGrowthApi.taskWork(goalId, signal), [goalId]);
    const { data, error, loading, reload } = useGrowth(load);
    const rows = data || [];
    const label = (row) => [nameOf(row), row.skill, row.dueAt && t('due.by', { date: day(row.dueAt) })].filter(Boolean).join(t('comma'));
    const isListed = !value || rows.some((row) => workKey(row) === value);
    return (
        <div className="sg-field">
            <label className="sg-label">{t('work.link')}
                <select className="sg-select" value={value} disabled={loading} onChange={(event) => onChange(event.target.value, rows.find((row) => workKey(row) === event.target.value))}>
                    <option value="">{t(loading ? 'work.loading' : 'work.none')}</option>
                    {!isListed && <option value={value}>{current?.state === 'closed' ? t('work.closed') : current ? nameOf(current) : t('work.chosen')}</option>}
                    {WORK_KINDS.map((kind) => [kind, rows.filter((row) => row.kind === kind)]).filter(([, list]) => list.length > 0).map(([kind, list]) => (
                        <optgroup key={kind} label={t(`work.kinds.${kind}`)}>
                            {list.map((row) => <option key={row.id} value={workKey(row)}>{label(row)}</option>)}
                        </optgroup>
                    ))}
                </select>
            </label>
            {error
                ? <p className="sg-error" role="alert">{t('work.error')} <button type="button" className="sg-button is-plain" onClick={reload}>{t('work.again')}</button></p>
                : <p className="sg-small">{t(!loading && rows.length === 0 ? 'work.empty' : 'work.hint')}</p>}
        </div>
    );
};

/** New tasks start with a title; "More" adds the rest. Old ones open with everything. */
export const TaskEditor = ({ task, goalId, busy, onSave, onCancel }) => {
    const { t } = useGrowthText();
    const [form, setForm] = useState({
        title: task.title, instructions: task.instructions, due: dayOf(task.dueAt), feedback: task.feedback, followUp: task.followUp, status: task.status, work: workKey(task.work)
    });
    const field = (key) => ({ value: form[key], onChange: (event) => setForm({ ...form, [key]: event.target.value }) });
    // Only the student sends a task, and a started task does not go back to "To do".
    const statuses = TASK_STATUSES.filter((key) => key === task.status || !['assigned', 'submitted_by_student'].includes(key));
    return (
        <form className="sg-edit" aria-label={t('tasks.edit', { name: task.title })} onSubmit={(event) => { event.preventDefault(); onSave(form); }}>
            <Field label={t('tasks.title')} {...field('title')} maxLength={200} required autoFocus />
            <div className="sg-pair">
                <div className="sg-label">{t('goals.status')}
                    <Picker label={t('goals.status')} value={form.status} onChange={(status) => setForm({ ...form, status })} options={statuses.map((key) => [key, t(`taskStatuses.${key}`)])} />
                </div>
                <Field label={t('tasks.due')} type="date" {...field('due')} />
            </div>
            <WorkPicker goalId={goalId} value={form.work} current={task.work} onChange={(work) => setForm({ ...form, work })} />
            <Field long label={t('tasks.instructions')} {...field('instructions')} maxLength={4000} />
            <Field long label={t('tasks.feedback')} hint={t('tasks.feedbackHint')} {...field('feedback')} maxLength={2000} />
            <Field label={t('tasks.followUp')} {...field('followUp')} maxLength={2000} />
            <Buttons busy={busy} onCancel={onCancel} />
        </form>
    );
};

export const NewTask = ({ goalId, busy, onAdd }) => {
    const { t } = useGrowthText();
    const nameOf = useWorkName();
    const [work, setWork] = useState('');
    const [title, setTitle] = useState('');
    const [instructions, setInstructions] = useState('');
    const [due, setDue] = useState('');
    const [more, setMore] = useState(false);
    const add = async (event) => {
        event.preventDefault();
        if (!title.trim()) return;
        const done = await onAdd({ title: title.trim(), instructions: instructions.trim(), dueDate: endOfDay(due), linkedWork: workFromKey(work) });
        if (!done) return;
        setTitle('');
        setInstructions('');
        setDue('');
        setWork('');
        setMore(false);
    };
    // The work gives a new task its name, which the teacher can still change.
    const pickWork = (key, row) => {
        setWork(key);
        if (row && !title.trim()) setTitle(nameOf(row).slice(0, 200));
    };
    return (
        <form className="sg-field" onSubmit={add}>
            <div className="sg-row is-tight">
                <input className="sg-input sg-grow" dir="auto" maxLength={200} aria-label={t('goals.newTask')} placeholder={t('goals.newTask')} value={title} onChange={(event) => setTitle(event.target.value)} />
                <button type="button" className="sg-button is-plain" aria-expanded={more} onClick={() => setMore(!more)}>{t('tasks.dateAndHelp')}</button>
                <button type="submit" className="sg-button" disabled={busy || !title.trim()}><HiOutlinePlus size={18} aria-hidden="true" />{t('add')}</button>
            </div>
            {more && (
                <>
                    <WorkPicker goalId={goalId} value={work} onChange={pickWork} />
                    <Field label={t('tasks.due')} type="date" value={due} onChange={(event) => setDue(event.target.value)} />
                    <Field long label={t('tasks.instructions')} maxLength={4000} value={instructions} onChange={(event) => setInstructions(event.target.value)} />
                </>
            )}
        </form>
    );
};
