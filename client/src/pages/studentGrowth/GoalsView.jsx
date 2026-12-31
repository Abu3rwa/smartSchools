import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { HiOutlineCheck, HiOutlinePlus } from 'react-icons/hi2';
import { studentGrowthApi } from '../../api/studentGrowthApi';
import { errorText, useDates, useGrowth, useGrowthText } from './growthHooks';
import { GoalTag, Picker, Progress } from './parts';
import { canEditGoal, dayInput, daysFromNow, endOfDay, firstTasks, newKey, taskState } from './utils/growthRules';

const useSkills = (classroom, subjectId) => {
    const load = useCallback((signal) => (subjectId
        ? studentGrowthApi.suggestedGoals(classroom.id, subjectId, signal)
        : Promise.resolve({ skills: [] })), [classroom.id, subjectId]);
    return useGrowth(load);
};

const NewGoal = ({ classroom, student, traits, onGiven, onCancel }) => {
    const { t } = useGrowthText();
    const id = useId();
    const canCharacter = classroom.level === 'full';
    const [kind, setKind] = useState(canCharacter ? 'character' : 'academic');
    const [traitId, setTraitId] = useState(traits[0]?._id || '');
    const [subjectId, setSubjectId] = useState(classroom.subjects[0]?.id || '');
    const [standardId, setStandardId] = useState('');
    const [title, setTitle] = useState('');
    const [day, setDay] = useState(daysFromNow(14));
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const key = useRef(newKey());
    const skills = useSkills(classroom, kind === 'academic' ? subjectId : '').data?.skills || [];

    const save = async (event) => {
        event.preventDefault();
        if (!title.trim()) return setError(t('missing.goal'));
        setBusy(true);
        setError('');
        try {
            const result = await studentGrowthApi.giveGoal({
                classId: classroom.id,
                studentIds: [student.id],
                kind,
                title: title.trim(),
                ...(kind === 'character' ? { traitId: traitId || null } : { subjectId, standardId: standardId || null }),
                checkInDate: endOfDay(day),
                tasks: [],
                requestKey: key.current
            });
            if (result.skipped.length) {
                setBusy(false);
                return setError(t(`skipped.${result.skipped[0].reason}`, { name: student.name }));
            }
            return onGiven();
        } catch (failure) {
            setError(errorText(failure, t));
            setBusy(false);
        }
        return undefined;
    };

    return (
        <form className="sg-card sg-new-goal" aria-label={t('goals.new')} onSubmit={save}>
            <div className="sg-row">
                <Picker label={t('goals.kind')} value={kind} onChange={setKind}
                    options={[...(canCharacter ? ['character'] : []), 'academic'].map((row) => [row, t(`goalKinds.${row}`)])} />
                {kind === 'character'
                    ? <Picker label={t('columns.trait')} value={traitId} onChange={setTraitId} options={[...traits.map((row) => [row._id, row.name]), ['', t('write.noTrait')]]} />
                    : (
                        <>
                            <Picker label={t('goals.subject')} value={subjectId} onChange={(value) => { setSubjectId(value); setStandardId(''); }} options={classroom.subjects.map((row) => [row.id, row.name])} />
                            <Picker label={t('goals.skill')} value={standardId} onChange={setStandardId} className="is-long"
                                options={[['', t('goals.noSkill')], ...skills.map((row) => [row.id, row.name])]} />
                        </>
                    )}
                <label className="sg-inline" htmlFor={`${id}-day`}>{t('goals.checkOn')}
                    <input id={`${id}-day`} type="date" className="sg-input sg-date" min={dayInput(new Date())} value={day} onChange={(event) => setDay(event.target.value)} />
                </label>
            </div>
            <div className="sg-row">
                <input className="sg-input sg-grow" autoFocus maxLength={200} aria-label={t('goals.goal')} placeholder={t('goals.write')} value={title} onChange={(event) => setTitle(event.target.value)} />
                <button type="submit" className="sg-button is-main" disabled={busy}>{t(busy ? 'saving' : 'goals.give')}</button>
                <button type="button" className="sg-button" onClick={onCancel}>{t('cancel')}</button>
            </div>
            {error && <p role="alert" className="sg-error">{error}</p>}
        </form>
    );
};

const Suggestion = ({ classroom, student, onGiven }) => {
    const { t } = useGrowthText();
    const [subjectId, setSubjectId] = useState(classroom.subjects[0]?.id || '');
    const [skippedIds, setSkippedIds] = useState([]);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const key = useRef({});
    const { data } = useSkills(classroom, subjectId);
    const skill = data?.skills.find((row) => !skippedIds.includes(row.id) && row.students.some((entry) => entry.id === student.id));
    if (!skill && classroom.subjects.length < 2) return null;
    const status = skill?.students.find((entry) => entry.id === student.id).status;
    const use = async () => {
        key.current[skill.id] ||= newKey();
        setBusy(true);
        setError('');
        try {
            await studentGrowthApi.giveGoal({
                classId: classroom.id, studentIds: [student.id], kind: 'academic', title: skill.name.slice(0, 200), subjectId, standardId: skill.id,
                checkInDate: endOfDay(daysFromNow(14)), tasks: firstTasks(skill, t).map((title) => ({ title: title.slice(0, 200) })), requestKey: key.current[skill.id]
            });
            onGiven();
        } catch (failure) {
            setError(errorText(failure, t));
            setBusy(false);
        }
    };
    return (
        <section className="sg-card sg-suggestion" aria-label={t('goals.suggested')}>
            {classroom.subjects.length > 1 && (
                <Picker label={t('goals.subject')} value={subjectId} onChange={setSubjectId} options={classroom.subjects.map((row) => [row.id, row.name])} />
            )}
            <div className="sg-grow">
                <h3>{skill ? t('goals.suggestedIs', { skill: skill.name }) : t(data ? 'goals.noSuggestion' : 'loading')}</h3>
                {skill && <p className="sg-muted">{t('goals.suggestedWhy', { level: t(`levels.${status}`) })}</p>}
                {error && <p role="alert" className="sg-error">{error}</p>}
            </div>
            {skill && (
                <div className="sg-row">
                    <button type="button" className="sg-button is-main" disabled={busy} onClick={use}>{t(busy ? 'saving' : 'goals.use')}</button>
                    <button type="button" className="sg-button" onClick={() => setSkippedIds([...skippedIds, skill.id])}>{t('notNow')}</button>
                </div>
            )}
        </section>
    );
};

const TaskRow = ({ task, canEdit, run }) => {
    const { t } = useGrowthText();
    const { day } = useDates();
    const [feedback, setFeedback] = useState('');
    const state = taskState(task);
    return (
        <li>
            <div className="sg-between is-top">
                <span dir="auto">{task.title}</span>
                <span className={`sg-pill is-${state}`}>{t(`taskStates.${state}`)}</span>
            </div>
            {!task.done && task.dueAt && <p className="sg-small">{t('due.by', { date: day(task.dueAt) })}</p>}
            {state === 'sent' && (
                <div className="sg-sent">
                    <p dir="auto">{task.studentNote ? t('goals.wrote', { text: task.studentNote }) : t('goals.sentNoNote')}</p>
                    {canEdit && (
                        <>
                            <input className="sg-input" maxLength={500} aria-label={t('goals.feedback')} placeholder={t('goals.feedback')} value={feedback} onChange={(event) => setFeedback(event.target.value)} />
                            <div className="sg-row">
                                <button type="button" className="sg-button is-main" onClick={() => run(() => studentGrowthApi.reviewTask(task.id, { status: 'completed', teacherFeedback: feedback }))}>
                                    <HiOutlineCheck size={18} aria-hidden="true" />{t('goals.accept')}
                                </button>
                                <button type="button" className="sg-button" onClick={() => run(() => studentGrowthApi.reviewTask(task.id, { status: 'needs_revision', teacherFeedback: feedback }))}>{t('taskStates.again')}</button>
                            </div>
                        </>
                    )}
                </div>
            )}
        </li>
    );
};

const GoalCard = ({ goal, level, canEdit, isOpened, reload }) => {
    const { t } = useGrowthText();
    const { day } = useDates();
    const [draft, setDraft] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const card = useRef(null);
    useEffect(() => { if (isOpened) card.current?.scrollIntoView({ block: 'center' }); }, [isOpened]);
    const met = goal.status === 'completed';
    const run = async (action) => {
        if (busy) return;
        setBusy(true);
        setError('');
        try {
            await action();
            setDraft('');
            reload();
        } catch (failure) {
            setError(errorText(failure, t));
        } finally {
            setBusy(false);
        }
    };
    const about = goal.kind === 'character'
        ? goal.traits.map((row) => row.name).join(t('comma'))
        : [goal.subject?.name, goal.skill?.name].filter(Boolean).join(': ');
    const seen = goal.kind === 'character'
        ? (goal.traits.length ? t('goals.noteCount', { count: goal.noteCount || 0 }) : '')
        : (goal.skill && level ? t('goals.classWork', { level: t(`levels.${level.status || 'none'}`) }) : '');
    return (
        <section ref={card} className={`sg-card sg-goal is-${goal.kind}${isOpened ? ' is-opened' : ''}`} aria-label={goal.title} aria-busy={busy}>
            <div className="sg-row is-tight"><GoalTag kind={goal.kind} /><span className="sg-muted" dir="auto">{about}</span></div>
            <h3 dir="auto">{goal.title}</h3>
            {seen && <p>{seen}</p>}
            <Progress done={goal.tasksDone} total={goal.tasks.length} />
            {goal.tasks.length > 0 && <ul className="sg-tasks">{goal.tasks.map((task) => <TaskRow key={task.id} task={task} canEdit={canEdit && !busy} run={run} />)}</ul>}
            {canEdit && !met && (
                <form className="sg-row" onSubmit={(event) => { event.preventDefault(); if (draft.trim()) run(() => studentGrowthApi.addTask(goal.id, { title: draft.trim() })); }}>
                    <input className="sg-input sg-grow" maxLength={200} aria-label={t('goals.newTask')} placeholder={t('goals.newTask')} value={draft} onChange={(event) => setDraft(event.target.value)} />
                    <button type="submit" className="sg-button" disabled={busy || !draft.trim()}><HiOutlinePlus size={18} aria-hidden="true" />{t('add')}</button>
                </form>
            )}
            {error && <p role="alert" className="sg-error">{error}</p>}
            <div className="sg-goal-end">
                <span className={goal.check?.due && !met ? 'sg-late' : 'sg-muted'}>{met ? t('goals.met') : goal.check?.at ? t('goals.checkBy', { date: day(goal.check.at) }) : t('goals.noCheck')}</span>
                <span className="sg-row">
                    <Link className="sg-link" to={`/portal/plp/records/${goal.recordId}?goalId=${goal.id}`}>{t('goals.more')}</Link>
                    {canEdit && (
                        <>
                            <button type="button" className="sg-button" disabled={busy}
                                onClick={() => run(() => studentGrowthApi.reviewGoal(goal.id, { outcome: 'continue', checkInDate: endOfDay(daysFromNow(14)) }))}>{t(met ? 'goals.reopen' : 'goals.keep')}</button>
                            {!met && (
                                <button type="button" className="sg-button is-main" disabled={busy} onClick={() => run(() => studentGrowthApi.reviewGoal(goal.id, { outcome: 'complete' }))}>
                                    <HiOutlineCheck size={18} aria-hidden="true" />{t('goals.met')}
                                </button>
                            )}
                        </>
                    )}
                </span>
            </div>
            {goal.recordStatus !== 'in_progress' && <p className="sg-small">{t('goals.closed')}</p>}
        </section>
    );
};

export default function GoalsView({ scope, classroom, data, traits, openedGoalId, reload }) {
    const { t } = useGrowthText();
    const opened = data.goals.find((row) => row.id === openedGoalId);
    const [kind, setKind] = useState('all');
    const [state, setState] = useState(opened?.status === 'completed' ? 'met' : 'now');
    const [adding, setAdding] = useState(false);
    const hasSkill = data.goals.some((row) => row.kind === 'academic' && row.skill);
    const loadLevels = useCallback((signal) => (hasSkill
        ? studentGrowthApi.goalLevels(data.student.id, classroom.id, signal) : Promise.resolve({})), [hasSkill, data.student.id, classroom.id]);
    const levels = useGrowth(loadLevels).data || {};
    const goals = useMemo(() => data.goals.filter((row) => (kind === 'all' || row.kind === kind)
        && (row.status === 'completed') === (state === 'met')), [data.goals, kind, state]);
    const canGive = scope.canWritePlp && (classroom.level === 'full' || classroom.subjects.length > 0);
    const given = () => { setAdding(false); setKind('all'); setState('now'); reload(); };

    return (
        <>
            <div className="sg-between">
                <div className="sg-row" role="group" aria-label={t('filters')}>
                    <Picker label={t('goals.kind')} value={kind} onChange={setKind} options={[['all', t('goals.all')], ['character', t('goalKinds.character')], ['academic', t('goalKinds.academic')]]} />
                    <Picker label={t('goals.status')} value={state} onChange={setState} options={[['now', t('goals.now')], ['met', t('goals.metList')]]} />
                </div>
                {canGive && <button type="button" className="sg-button" aria-expanded={adding} onClick={() => setAdding(!adding)}><HiOutlinePlus size={18} aria-hidden="true" />{t('goals.new')}</button>}
            </div>
            {adding && <NewGoal classroom={classroom} student={data.student} traits={traits} onGiven={given} onCancel={() => setAdding(false)} />}
            {canGive && classroom.subjects.length > 0 && kind !== 'character' && state === 'now' && !adding && (
                <Suggestion key={data.goals.length} classroom={classroom} student={data.student} onGiven={given} />
            )}
            {goals.length === 0
                ? <div className="sg-card sg-message"><p>{t('goals.none')}</p></div>
                : (
                    <div className="sg-goals">
                        {goals.map((goal) => (
                            <GoalCard key={goal.id} goal={goal} level={goal.skill && levels[goal.skill.id]} canEdit={canEditGoal(scope, classroom, goal)} isOpened={goal.id === openedGoalId} reload={reload} />
                        ))}
                    </div>
                )}
        </>
    );
}
