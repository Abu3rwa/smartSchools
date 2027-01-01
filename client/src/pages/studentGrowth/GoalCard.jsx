import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { HiOutlineCheck } from 'react-icons/hi2';
import { studentGrowthApi } from '../../api/studentGrowthApi';
import '../plp/PLP.css';
import PlpGoalPracticeLinks from '../plp/PlpGoalPracticeLinks';
import { useDates, useGrowthText, useRun, useWorkName } from './growthHooks';
import { GoalEditor, GoalReview, NewTask, TaskEditor } from './GoalForms';
import { GoalTag, MoreMenu, Picker, Progress } from './parts';
import { canEditGoal, canWriteGoal, daysFromNow, endOfDay, taskChanges, taskState } from './utils/growthRules';

const CopyGoal = lazy(() => import('./CopyGoal'));

/** The linked work and how far the student is. When it is finished, the task is done. */
const WorkLine = ({ work }) => {
    const { t } = useGrowthText();
    const nameOf = useWorkName();
    if (work.state === 'closed') return <p className="sg-small">{t(`work.kinds.${work.kind}`)}: {t('work.closed')}</p>;
    return (
        <p className="sg-row is-tight">
            <span className="sg-small" dir="auto"><strong>{t(`work.kinds.${work.kind}`)}:</strong> {nameOf(work)}</span>
            <span className={`sg-pill${['done', 'handed_in'].includes(work.state) ? ' is-done' : ''}`}>{t(`work.states.${work.state}`)}</span>
            {work.score && <span className="sg-small">{t('work.score', work.score)}</span>}
        </p>
    );
};

const TaskRow = ({ task, goalId, canWrite, isOpened, busy, run }) => {
    const { t } = useGrowthText();
    const { day } = useDates();
    const [feedback, setFeedback] = useState('');
    const [editing, setEditing] = useState(false);
    const row = useRef(null);
    useEffect(() => { if (isOpened) row.current?.scrollIntoView({ block: 'center' }); }, [isOpened]);
    const state = taskState(task);
    const check = (status) => run(() => studentGrowthApi.reviewTask(task.id, { status, ...(feedback.trim() ? { teacherFeedback: feedback.trim() } : {}) }));
    const save = async (form) => {
        const { update, review } = taskChanges(task, form);
        const done = await run(async () => {
            if (update) await studentGrowthApi.updateTask(task.id, update);
            if (review) await studentGrowthApi.reviewTask(task.id, review);
        });
        if (done) setEditing(false);
    };
    const removeTask = () => {
        if (window.confirm(t('tasks.deleteAsk', { name: task.title }))) run(() => studentGrowthApi.deleteTask(task.id));
    };
    if (editing) return <li><TaskEditor task={task} goalId={goalId} busy={busy} onSave={save} onCancel={() => setEditing(false)} /></li>;
    return (
        <li ref={row} className={isOpened ? 'is-opened' : undefined}>
            <div className="sg-task-line">
                <div>
                    <span dir="auto">{task.title}</span>
                    {!task.done && task.dueAt && <p className={state === 'late' ? 'sg-late' : 'sg-small'}>{t('due.by', { date: day(task.dueAt) })}</p>}
                </div>
                <span className={`sg-pill is-${state}`}>{t(`taskStates.${state}`)}</span>
                {canWrite && (
                    <MoreMenu label={t('tasks.more', { name: task.title })} items={[
                        { key: 'edit', text: t('edit'), onClick: () => setEditing(true) },
                        task.status === 'assigned' && { key: 'start', text: t('tasks.start'), onClick: () => run(() => studentGrowthApi.updateTask(task.id, { status: 'in_progress' })) },
                        !task.done && { key: 'done', text: t('tasks.finish'), onClick: () => check('completed') },
                        !task.done && { key: 'read', text: t('tasks.markRead'), onClick: () => check('reviewed') },
                        task.status === 'assigned' && { key: 'delete', text: t('delete'), danger: true, onClick: removeTask }
                    ]} />
                )}
            </div>
            {task.work && <WorkLine work={task.work} />}
            {task.instructions && <p className="sg-small" dir="auto">{task.instructions}</p>}
            {state !== 'sent' && task.studentNote && <p className="sg-small" dir="auto">{t('goals.wrote', { text: task.studentNote })}</p>}
            {task.feedback && <p className="sg-small" dir="auto"><strong>{t('tasks.feedback')}:</strong> {task.feedback}</p>}
            {task.followUp && <p className="sg-small" dir="auto"><strong>{t('tasks.followUp')}:</strong> {task.followUp}</p>}
            {canWrite && task.noticeFailed && (
                <div className="sg-row is-tight" role="status">
                    <span className="sg-late">{t('tasks.noticeFailed')}</span>
                    <button type="button" className="sg-button" disabled={busy} onClick={() => run(() => studentGrowthApi.resendNotice(task.id))}>{t('tasks.resend')}</button>
                </div>
            )}
            {state === 'sent' && (
                <div className="sg-sent">
                    <p dir="auto">{task.studentNote ? t('goals.wrote', { text: task.studentNote }) : t('goals.sentNoNote')}</p>
                    {canWrite && (
                        <>
                            <input className="sg-input" dir="auto" maxLength={500} aria-label={t('goals.feedback')} placeholder={t('goals.feedback')} value={feedback} onChange={(event) => setFeedback(event.target.value)} />
                            <div className="sg-row">
                                <button type="button" className="sg-button is-main" disabled={busy} onClick={() => check('completed')}><HiOutlineCheck size={18} aria-hidden="true" />{t('goals.accept')}</button>
                                <button type="button" className="sg-button" disabled={busy} onClick={() => check('needs_revision')}>{t('taskStates.again')}</button>
                            </div>
                        </>
                    )}
                </div>
            )}
        </li>
    );
};

const Steps = ({ goal, canWrite, run }) => {
    const { t } = useGrowthText();
    const { day } = useDates();
    const change = (index, status) => run(() => studentGrowthApi.updateGoal(goal.id, {
        milestones: goal.milestones.map((row, at) => (at === index ? { ...row, status } : row))
    }));
    return (
        <div className="sg-field">
            <p className="sg-label">{t('goals.steps')}</p>
            <ol className="sg-steps">
                {goal.milestones.map((row, index) => (
                    <li key={`${index}-${row.title}`}>
                        <span dir="auto">{row.title}{row.targetDate && <span className="sg-small sg-block">{t('due.by', { date: day(row.targetDate) })}</span>}</span>
                        {canWrite
                            ? <Picker label={t('goals.stepStatus', { name: row.title })} value={row.status} onChange={(status) => change(index, status)} options={['pending', 'achieved', 'adjusted'].map((key) => [key, t(`stepStates.${key}`)])} />
                            : <span className="sg-pill">{t(`stepStates.${row.status}`)}</span>}
                    </li>
                ))}
            </ol>
        </div>
    );
};

/** What was written about the goal. Closed until it is asked for. */
const About = ({ goal }) => {
    const { t } = useGrowthText();
    const { fullDay } = useDates();
    const facts = [
        ['why', goal.description], ['start', goal.startingPoint], ['success', goal.successCriteria], ['progressNote', goal.progressNote],
        ['target', goal.targetDate && fullDay(goal.targetDate)],
        ['lastReview', goal.review && [t(`outcomes.${goal.review.outcome || 'continue'}`), fullDay(goal.review.at), goal.review.note].filter(Boolean).join('. ')]
    ].filter(([, text]) => text);
    if (!facts.length) return null;
    return (
        <details className="sg-details">
            <summary>{t('goals.about')}</summary>
            <dl className="sg-facts">
                {facts.map(([key, text]) => <div key={key}><dt>{t(`goals.${key}`)}</dt><dd dir="auto">{text}</dd></div>)}
            </dl>
        </details>
    );
};

export default function GoalCard({ goal, level, scope, classroom, isOpened, openedTaskId, reload }) {
    const { t } = useGrowthText();
    const { day } = useDates();
    const { busy, error, setError, run: start } = useRun();
    const [form, setForm] = useState('');
    const [copying, setCopying] = useState(false);
    const [practice, setPractice] = useState(goal.practice.length > 0);
    const card = useRef(null);
    useEffect(() => { if (isOpened && !openedTaskId) card.current?.scrollIntoView({ block: 'center' }); }, [isOpened, openedTaskId]);
    const practiceGoal = useMemo(() => ({ _id: goal.id, linkedPractice: goal.practice }), [goal.id, goal.practice]);
    const canEdit = canEditGoal(scope, classroom, goal);
    const canWrite = canWriteGoal(scope, classroom, goal);
    // The server keeps copying and practice links for the homeroom teacher.
    const isHome = canWrite && classroom.level === 'full';
    const isMet = goal.status === 'completed';
    const isNow = goal.status === 'active';
    const run = async (action) => {
        const done = await start(action);
        if (done) { setForm(''); reload(); }
        return done;
    };
    const setStatus = (status) => run(() => studentGrowthApi.updateGoal(goal.id, { status }));
    const keep = () => run(() => studentGrowthApi.reviewGoal(goal.id, { outcome: 'continue', checkInDate: endOfDay(daysFromNow(14)) }));
    const removeGoal = () => {
        if (goal.tasks.length) return setError(t('goals.deleteTasksFirst'));
        if (window.confirm(t('goals.deleteAsk', { name: goal.title }))) run(() => studentGrowthApi.deleteGoal(goal.id));
        return undefined;
    };
    const about = goal.kind === 'character'
        ? goal.traits.map((row) => row.name).join(t('comma'))
        : [goal.subject?.name, goal.skill?.name].filter(Boolean).join(': ');
    const seen = goal.kind === 'character'
        ? (goal.traits.length ? t('goals.noteCount', { count: goal.noteCount || 0 }) : '')
        : (goal.skill && level ? t('goals.classWork', { level: t(`levels.${level.status || 'none'}`) }) : '');

    return (
        <section ref={card} className={`sg-card sg-goal is-${goal.kind}${isOpened ? ' is-opened' : ''}`} aria-label={goal.title} aria-busy={busy}>
            <div className="sg-task-line">
                <div className="sg-row is-tight"><GoalTag kind={goal.kind} /><span className="sg-muted" dir="auto">{about}</span></div>
                <MoreMenu label={t('goals.more', { name: goal.title })} items={[
                    canWrite && { key: 'edit', text: t('edit'), onClick: () => setForm('edit') },
                    canEdit && { key: 'review', text: t('goals.review'), onClick: () => setForm('review') },
                    isHome && { key: 'copy', text: t('copy.title'), onClick: () => setCopying(true) },
                    isHome && !practice && { key: 'practice', text: t('goals.linkPractice'), onClick: () => setPractice(true) },
                    canWrite && isNow && { key: 'later', text: t('goals.carry'), onClick: () => setStatus('carried_forward') },
                    canWrite && goal.status !== 'archived' && { key: 'away', text: t('goals.putAway'), onClick: () => setStatus('archived') },
                    canEdit && { key: 'delete', text: t('delete'), danger: true, onClick: removeGoal }
                ]} />
            </div>
            {form === 'edit' && <GoalEditor goal={goal} busy={busy} onCancel={() => setForm('')} onSave={(change) => run(() => studentGrowthApi.updateGoal(goal.id, change))} />}
            {form === 'review' && <GoalReview goal={goal} busy={busy} onCancel={() => setForm('')} onSave={(change) => run(() => studentGrowthApi.reviewGoal(goal.id, change))} />}
            {form !== 'edit' && (
                <>
                    <h3 dir="auto">{goal.title}</h3>
                    {seen && <p>{seen}</p>}
                    <Progress done={goal.tasksDone} total={goal.tasks.length} />
                    <About goal={goal} />
                    {goal.milestones.length > 0 && <Steps goal={goal} canWrite={canWrite && !busy} run={run} />}
                    {goal.tasks.length > 0 && (
                        <ul className="sg-tasks">
                            {goal.tasks.map((task) => <TaskRow key={task.id} task={task} goalId={goal.id} canWrite={canWrite} isOpened={task.id === openedTaskId} busy={busy} run={run} />)}
                        </ul>
                    )}
                    {canWrite && isNow && <NewTask goalId={goal.id} busy={busy} onAdd={(task) => run(() => studentGrowthApi.addTask(goal.id, task))} />}
                    {practice && classroom.level === 'full' && <PlpGoalPracticeLinks goal={practiceGoal} canWrite={isHome} onSaved={reload} />}
                </>
            )}
            {error && <p role="alert" className="sg-error">{error}</p>}
            <div className="sg-goal-end">
                <span className={goal.check.due && isNow ? 'sg-late' : 'sg-muted'}>
                    {!isNow ? t(`goalStates.${goal.status}`) : goal.check.at ? t('goals.checkBy', { date: day(goal.check.at) }) : t('goals.noCheck')}
                </span>
                <span className="sg-row">
                    {canEdit && isNow && <button type="button" className="sg-button" disabled={busy} onClick={keep}>{t('goals.keep')}</button>}
                    {canEdit && isNow && (
                        <button type="button" className="sg-button is-main" disabled={busy} onClick={() => run(() => studentGrowthApi.reviewGoal(goal.id, { outcome: 'complete' }))}>
                            <HiOutlineCheck size={18} aria-hidden="true" />{t('goals.met')}
                        </button>
                    )}
                    {canEdit && isMet && <button type="button" className="sg-button" disabled={busy} onClick={keep}>{t('goals.reopen')}</button>}
                    {canWrite && !isNow && !(canEdit && isMet) && <button type="button" className="sg-button" disabled={busy} onClick={() => setStatus('active')}>{t('goals.reopen')}</button>}
                </span>
            </div>
            {goal.recordStatus !== 'in_progress' && <p className="sg-small">{t(`goals.record.${goal.recordStatus}`)}</p>}
            {copying && <Suspense fallback={null}><CopyGoal goal={goal} onClose={() => setCopying(false)} /></Suspense>}
        </section>
    );
}
