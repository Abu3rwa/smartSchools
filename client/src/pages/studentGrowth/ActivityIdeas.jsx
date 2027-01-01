import { useCallback, useState } from 'react';
import { HiOutlinePlus } from 'react-icons/hi2';
import { studentGrowthApi } from '../../api/studentGrowthApi';
import { useGrowth, useGrowthText, useRecordName, useRun } from './growthHooks';
import { Buttons } from './GoalForms';
import { Field, Loaded, MoreMenu, Picker } from './parts';
import { canWriteGoal, dayInput, endOfDay } from './utils/growthRules';

const IdeaForm = ({ idea, goals, traits, busy, onSave, onCancel }) => {
    const { t } = useGrowthText();
    const [form, setForm] = useState({
        title: idea?.title || '',
        instructions: idea?.instructions || '',
        traitId: idea?.traitId?._id || traits[0]?._id || '',
        goal: idea?.goal?._id || '',
        due: idea?.dueDate ? dayInput(new Date(idea.dueDate)) : ''
    });
    const field = (key) => ({ value: form[key], onChange: (event) => setForm({ ...form, [key]: event.target.value }) });
    const save = (event) => {
        event.preventDefault();
        const { due, ...rest } = form;
        onSave({ ...rest, title: form.title.trim(), traitId: form.traitId || null, goal: form.goal || null, dueDate: endOfDay(due) });
    };
    return (
        <form className="sg-edit" aria-label={t('ideas.add')} onSubmit={save}>
            <Field label={t('ideas.name')} {...field('title')} maxLength={200} required autoFocus />
            <Field long label={t('tasks.instructions')} {...field('instructions')} maxLength={2000} />
            <div className="sg-row">
                <Picker label={t('columns.trait')} value={form.traitId} onChange={(traitId) => setForm({ ...form, traitId })} options={traits.map((row) => [row._id, row.name])} />
                <Picker label={t('goals.goal')} value={form.goal} onChange={(goal) => setForm({ ...form, goal })} className="is-long" options={[['', t('ideas.noGoal')], ...goals.map((row) => [row.id, row.title])]} />
                <label className="sg-inline">{t('tasks.due')}<input type="date" className="sg-input sg-date" {...field('due')} /></label>
            </div>
            <Buttons busy={busy} onCancel={onCancel} />
        </form>
    );
};

/** Gives an idea to the student as a task of one goal. */
const GiveIdea = ({ idea, goals, busy, onGive, onCancel }) => {
    const { t } = useGrowthText();
    const [goalId, setGoalId] = useState(goals.some((row) => row.id === idea.goal?._id) ? idea.goal._id : goals[0]?.id || '');
    if (!goals.length) return <p className="sg-muted">{t('ideas.needGoal')}</p>;
    return (
        <form className="sg-row" onSubmit={(event) => { event.preventDefault(); onGive(goalId); }}>
            <Picker label={t('ideas.forGoal')} value={goalId} onChange={setGoalId} className="is-long" options={goals.map((row) => [row.id, row.title])} />
            <Buttons busy={busy} save="ideas.give" onCancel={onCancel} />
        </form>
    );
};

const Ideas = ({ recordId, goals, recordGoals, traits, canWrite, onGiven }) => {
    const { t } = useGrowthText();
    const load = useCallback((signal) => studentGrowthApi.activities(recordId, signal), [recordId]);
    const page = useGrowth(load);
    const { busy, error, run } = useRun();
    // { mode: 'add' | 'edit' | 'give', idea }
    const [open, setOpen] = useState(null);
    const act = async (action) => {
        if (await run(action)) { setOpen(null); page.reload(); return true; }
        return false;
    };
    const give = async (idea, goalId) => {
        const given = await act(async () => {
            const task = await studentGrowthApi.addTask(goalId, { title: idea.title.slice(0, 200), instructions: idea.instructions || '', dueDate: idea.dueDate || null });
            // Ideas from notes are made each time, so only a saved one keeps its task.
            if (idea._id && idea.source === 'added_by_teacher') await studentGrowthApi.updateActivity(idea._id, { task: task._id, taskStatus: task.status });
        });
        if (given) onGiven();
    };
    const removeIdea = (idea) => {
        if (window.confirm(t('ideas.deleteAsk', { name: idea.title }))) act(() => studentGrowthApi.deleteActivity(idea._id));
    };
    const is = (mode, idea) => open?.mode === mode && open.idea === idea;
    return (
        <>
            {canWrite && open?.mode !== 'add' && <div><button type="button" className="sg-button" onClick={() => setOpen({ mode: 'add' })}><HiOutlinePlus size={18} aria-hidden="true" />{t('ideas.add')}</button></div>}
            {open?.mode === 'add' && <IdeaForm goals={recordGoals} traits={traits} busy={busy} onCancel={() => setOpen(null)} onSave={(form) => act(() => studentGrowthApi.addActivity(recordId, form))} />}
            {error && <p role="alert" className="sg-error">{error}</p>}
            <Loaded state={page} empty={page.data?.length === 0 ? t('ideas.none') : ''}>
                {(ideas) => (
                    <ul className="sg-tasks">
                        {ideas.map((idea, index) => {
                            const own = idea.source === 'added_by_teacher' && !idea.isVirtual;
                            if (is('edit', idea)) {
                                return <li key={idea._id}><IdeaForm idea={idea} goals={recordGoals} traits={traits} busy={busy} onCancel={() => setOpen(null)} onSave={(form) => act(() => studentGrowthApi.updateActivity(idea._id, form))} /></li>;
                            }
                            return (
                                <li key={idea._id || `${index}-${idea.title}`}>
                                    <div className="sg-task-line">
                                        <div>
                                            <strong dir="auto">{idea.title}</strong>
                                            <p className="sg-small">{[t(own ? 'ideas.fromTeacher' : 'ideas.fromNotes'), idea.traitId?.name, idea.task && t(`taskStatuses.${idea.task.status}`)].filter(Boolean).join('. ')}</p>
                                        </div>
                                        {canWrite && <button type="button" className="sg-button" aria-expanded={is('give', idea)} onClick={() => setOpen({ mode: 'give', idea })}>{t('ideas.give')}</button>}
                                        {canWrite && own && (
                                            <MoreMenu label={t('ideas.more', { name: idea.title })} items={[
                                                { key: 'edit', text: t('edit'), onClick: () => setOpen({ mode: 'edit', idea }) },
                                                { key: 'delete', text: t('delete'), danger: true, onClick: () => removeIdea(idea) }
                                            ]} />
                                        )}
                                    </div>
                                    {idea.instructions && <p className="sg-small" dir="auto">{idea.instructions}</p>}
                                    {is('give', idea) && <GiveIdea idea={idea} goals={goals} busy={busy} onCancel={() => setOpen(null)} onGive={(goalId) => give(idea, goalId)} />}
                                </li>
                            );
                        })}
                    </ul>
                )}
            </Loaded>
        </>
    );
};

/** Ideas to choose tasks from, for one round of the student. Loaded when opened. */
export default function ActivityIdeas({ scope, classroom, data, traits, reload }) {
    const { t } = useGrowthText();
    const recordName = useRecordName();
    const records = data.records.filter((row) => row.academicYear === scope.academicYear);
    const [picked, setPicked] = useState('');
    const [open, setOpen] = useState(false);
    const record = records.find((row) => row.id === picked) || records.find((row) => row.status !== 'locked') || records[0];
    if (!record) return null;
    const goals = data.goals.filter((row) => row.status === 'active' && canWriteGoal(scope, classroom, row));
    return (
        <details className="sg-card is-small sg-details" onToggle={(event) => setOpen(event.currentTarget.open)}>
            <summary>{t('ideas.title')}</summary>
            {open && (
                <>
                    {records.length > 1 && <div><Picker label={t('record.round')} value={record.id} onChange={setPicked} options={records.map((row) => [row.id, recordName(row)])} /></div>}
                    <Ideas key={record.id} recordId={record.id} goals={goals} recordGoals={data.goals.filter((row) => row.recordId === record.id)} traits={traits}
                        canWrite={scope.canWritePlp && record.status !== 'locked'} onGiven={reload} />
                </>
            )}
        </details>
    );
}
