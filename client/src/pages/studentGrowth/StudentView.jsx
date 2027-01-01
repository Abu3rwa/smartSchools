import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router-dom';
import { HiOutlineArrowLeft, HiOutlineClock, HiOutlineFlag, HiOutlinePlus, HiOutlinePrinter, HiOutlineUsers } from 'react-icons/hi2';
import { studentGrowthApi } from '../../api/studentGrowthApi';
import supportService from '../../services/supportService';
import { useCanAskSupport, useDates, useGrowth, useGrowthText, useNoteLine, usePatternText, useRun } from './growthHooks';
import AskSupport from './AskSupport';
import { Buttons } from './GoalForms';
import GoalsView from './GoalsView';
import RecordView from './RecordView';
import { Avatar, Field, GoalTag, KindIcon, Loaded, MoreMenu, Picker, Progress } from './parts';
import { GROWTH_PATH, KINDS, classText, timeline } from './utils/growthRules';

const StudentPdf = lazy(() => import('./PdfDialog').then((file) => ({ default: file.StudentPdf })));

const Side = ({ id, icon, title, children }) => (
    <section className="sg-card is-small" aria-labelledby={id}><h2 id={id}>{icon}{title}</h2>{children}</section>
);

const Support = ({ classId, student, note }) => {
    const { t } = useTranslation(['studentGrowth', 'support']);
    const canAsk = useCanAskSupport();
    const load = useCallback(() => (canAsk ? supportService.getCases({ classId, search: student.name, limit: 20 }) : Promise.resolve({ cases: [] })), [canAsk, classId, student.name]);
    const page = useGrowth(load);
    if (!canAsk) return <div className="sg-card sg-message"><p>{t('support.off')}</p></div>;
    return (
        <Loaded state={page}>
            {(result) => {
                const cases = (result.cases || []).filter((row) => row.student.name === student.name);
                return (
                    <section className="sg-card" aria-labelledby="sg-support">
                        <h2 id="sg-support">{t('support.title')}</h2>
                        <p>{cases.length ? t('support.count', { count: cases.length }) : t('support.none', { name: student.name })}</p>
                        {cases.length > 0 && (
                            <ul className="sg-plain-list">
                                {cases.map((row) => (
                                    <li key={row.id} className="sg-between">
                                        <span>{[t(`support:status.${row.status}`), row.subjects.map((subject) => subject.name).filter(Boolean).join(t('comma'))].filter(Boolean).join('. ')}</span>
                                        <Link className="sg-button" to="/portal/support" state={{ openCase: row.id }}>{t('open')}</Link>
                                    </li>
                                ))}
                            </ul>
                        )}
                        <div className="sg-row">
                            {!cases.length && <AskSupport main classId={classId} studentId={student.id} note={note} />}
                            <Link className="sg-button" to="/portal/support">{t('support.open')}</Link>
                        </div>
                    </section>
                );
            }}
        </Loaded>
    );
};

const NoteEditor = ({ note, traits, busy, onSave, onCancel }) => {
    const { t } = useGrowthText();
    const [text, setText] = useState(note.text);
    const [traitId, setTraitId] = useState(note.trait?.id || '');
    const [readers, setReaders] = useState(note.visibility);
    // A trait that is no longer used stays on its old note until it is changed.
    const choices = traits.map((row) => [row._id, row.name]);
    if (note.trait && !choices.some(([id]) => id === note.trait.id)) choices.push([note.trait.id, note.trait.name]);
    const save = (event) => {
        event.preventDefault();
        onSave({
            ...(text.trim() === note.text ? {} : { note: text.trim() }),
            ...(traitId === (note.trait?.id || '') ? {} : { traitId: traitId || null }),
            ...(readers === note.visibility ? {} : { visibility: readers })
        });
    };
    return (
        <form className="sg-edit" aria-label={t('student.editNote')} onSubmit={save}>
            <Field long label={t('write.note')} value={text} maxLength={1000} required autoFocus onChange={(event) => setText(event.target.value)} />
            <div className="sg-row">
                <Picker label={t('columns.trait')} value={traitId} onChange={setTraitId} options={[...choices, ['', t('write.noTrait')]]} />
                {note.kind !== 'problem' && <Picker label={t('write.readers')} value={readers} onChange={setReaders} options={['staff', 'family'].map((key) => [key, t(`readers.${key}`)])} />}
            </div>
            <Buttons busy={busy} onCancel={onCancel} />
        </form>
    );
};

/** One note, with its changes for the homeroom teacher. Behavior keeps its own records. */
const Note = ({ row: { note, at }, traits, canChange, isClosed, reload }) => {
    const { t } = useGrowthText();
    const { day, time } = useDates();
    const line = useNoteLine();
    const { busy, error, run } = useRun();
    const [editing, setEditing] = useState(false);
    const act = async (action) => { if (await run(action)) { setEditing(false); reload(); } };
    const isBehavior = !note.id.startsWith('note:');
    const removeNote = () => {
        if (window.confirm(t('student.deleteNoteAsk'))) act(() => studentGrowthApi.deleteNote(note.noteId));
    };
    const items = isBehavior
        ? [{ key: 'behavior', text: t('student.inBehavior'), to: `${GROWTH_PATH}?tab=follow-up&view=records` }]
        : [
            canChange && !isClosed && note.canReword && { key: 'edit', text: t('edit'), onClick: () => setEditing(true) },
            canChange && !isClosed && { key: 'delete', text: t('delete'), danger: true, onClick: removeNote }
        ];
    return (
        <li>
            <span className={`sg-dot is-${note.kind}`}><KindIcon kind={note.kind} /></span>
            <div>
                <div className="sg-between is-top">
                    <strong className={`sg-ink-${note.kind}`}>{t(`kinds.${note.kind}`)}</strong>
                    <span className="sg-small">{day(at)}{t('comma')}{time(at)}</span>
                </div>
                {editing
                    ? <NoteEditor note={note} traits={traits} busy={busy} onCancel={() => setEditing(false)}
                        onSave={(change) => (Object.keys(change).length ? act(() => studentGrowthApi.updateNote(note.noteId, change)) : setEditing(false))} />
                    : (
                        <div className="sg-task-line">
                            <div>
                                <p dir="auto">{note.text || t('noText')}</p>
                                <p className="sg-small">{[line(note), note.author].filter(Boolean).join('. ')}</p>
                            </div>
                            <MoreMenu label={t('student.noteMore', { kind: t(`kinds.${note.kind}`), date: day(at) })} items={items} />
                        </div>
                    )}
                {error && <p role="alert" className="sg-error">{error}</p>}
                {note.originalText && <details className="sg-details"><summary>{t('student.ownWords')}</summary><p dir="auto">{note.originalText}</p></details>}
            </div>
        </li>
    );
};

const Everything = ({ data, classId, show, goalsLink, traits, canChange, reload }) => {
    const { t } = useGrowthText();
    const { day } = useDates();
    const patternText = usePatternText();
    const [filter, setFilter] = useState(KINDS.includes(show) ? show : 'all');
    const rows = timeline(data.notes, data.goals, filter, data.familyNoteIds);
    const now = data.goals.filter((row) => row.status === 'active');
    const closed = new Set(data.records.filter((row) => row.status === 'locked').map((row) => row.id));
    const family = data.familyNoteIds.length;
    return (
        <>
            <div className="sg-numbers">
                {KINDS.map((kind) => (
                    <div key={kind} className={`is-${kind}`}><KindIcon kind={kind} size={24} /><span><strong>{data.counts[kind] || 0}</strong>{t(`kindsMany.${kind}`)}</span></div>
                ))}
            </div>
            <div className="sg-columns">
                <section className="sg-card sg-main" aria-labelledby="sg-story">
                    <div className="sg-between">
                        <h2 id="sg-story">{t('student.story')}</h2>
                        <Picker label={t('show')} value={filter} onChange={setFilter}
                            options={[['all', t('student.allNotes')], ...KINDS.map((kind) => [kind, t(`kindsMany.${kind}`)]), ['family', t('student.familyReads')]]} />
                    </div>
                    {rows.length === 0 ? <p className="sg-muted">{t('student.noNotes')}</p> : (
                        <ul className="sg-notes">
                            {rows.map((row) => (row.type === 'task' ? (
                                <li key={row.id}>
                                    <span className="sg-dot is-task"><HiOutlineFlag size={20} aria-hidden="true" /></span>
                                    <div>
                                        <div className="sg-between is-top"><strong>{t('student.taskDone')}</strong><span className="sg-small">{day(row.at)}</span></div>
                                        <p dir="auto">{row.task.title}</p><p className="sg-small" dir="auto">{row.goal.title}</p>
                                    </div>
                                </li>
                            ) : (
                                <Note key={row.id} row={row} traits={traits} canChange={canChange} isClosed={closed.has(row.note.recordId)} reload={reload} />
                            )))}
                        </ul>
                    )}
                </section>
                <div className="sg-side is-narrow">
                    {data.pattern && (
                        <Side id="sg-pattern" icon={<HiOutlineClock size={22} aria-hidden="true" />} title={t('student.pattern')}>
                            <p>{patternText(data.pattern)}</p>
                            <AskSupport classId={classId} studentId={data.student.id} note={patternText(data.pattern)} />
                        </Side>
                    )}
                    <Side id="sg-goals-now" icon={<HiOutlineFlag size={22} aria-hidden="true" />} title={t('student.goalsNow')}>
                        {now.length === 0 && <p className="sg-muted">{t('noGoal')}</p>}
                        {now.slice(0, 4).map((goal) => (
                            <div key={goal.id} className="sg-mini"><GoalTag kind={goal.kind} /><span dir="auto">{goal.title}</span><Progress done={goal.tasksDone} total={goal.tasks.length} /></div>
                        ))}
                        <Link className="sg-link" to={goalsLink}>{t('student.seeGoals')}</Link>
                    </Side>
                    <Side id="sg-family" icon={<HiOutlineUsers size={22} aria-hidden="true" />} title={t('student.familyReads')}>
                        <p>{t('student.familyCount', { count: family })}</p>
                        {family > 0 && <button type="button" className="sg-button" onClick={() => setFilter('family')}>{t('student.seeFamily')}</button>}
                    </Side>
                </div>
            </div>
        </>
    );
};

export default function StudentView({ scope, classes, studentId, view, show, goalId, taskId, recordId, opensEmail, traits, studentLink, writeLink, backLink, onClass }) {
    const { t } = useGrowthText();
    const patternText = usePatternText();
    const navigate = useNavigate();
    const [printing, setPrinting] = useState(false);
    const load = useCallback((signal) => studentGrowthApi.student(studentId, signal), [studentId]);
    const page = useGrowth(load);
    const classId = page.data?.classroom?.id;
    useEffect(() => { if (classId) onClass(classId); }, [classId, onClass]);
    return (
        <Loaded state={page}>
            {(data) => {
                const classroom = classes.find((row) => row.id === data.classroom.id) || { subjects: [], ...data.classroom };
                return (
                    <>
                        <div className="sg-between">
                            <div className="sg-name is-big">
                                <Link className="sg-button is-icon" to={backLink} aria-label={t('student.back')}><HiOutlineArrowLeft size={20} aria-hidden="true" className="sg-flip" /></Link>
                                <Avatar name={data.student.name} size={52} />
                                <div><h2>{data.student.name}</h2><p className="sg-muted">{classText(classroom)}</p></div>
                            </div>
                            <div className="sg-row">
                                <nav className="sg-row is-tight" aria-label={data.student.name}>
                                    {['everything', 'goals', ...(classroom.level === 'full' ? ['record'] : []), 'support'].map((key) => (
                                        <Link key={key} className="sg-chip is-round" aria-current={view === key ? 'page' : undefined} to={studentLink(studentId, `&view=${key}`)}>{t(`views.${key}`)}</Link>
                                    ))}
                                </nav>
                                {classroom.level === 'full' && <button type="button" className="sg-button" onClick={() => setPrinting(true)}><HiOutlinePrinter size={18} aria-hidden="true" />{t('pdf.button')}</button>}
                                {(scope.canWritePlp || scope.canManageBehavior) && <Link className="sg-button is-main" to={writeLink}><HiOutlinePlus size={18} aria-hidden="true" />{t('student.newNote')}</Link>}
                            </div>
                        </div>
                        {printing && <Suspense fallback={null}><StudentPdf student={data.student} recordId={view === 'record' ? recordId : ''} onClose={() => setPrinting(false)} /></Suspense>}
                        {view === 'goals' && <GoalsView scope={scope} classroom={classroom} data={data} traits={traits} openedGoalId={goalId} openedTaskId={taskId} reload={page.reload} />}
                        {view === 'record' && classroom.level === 'full' && (
                            <RecordView key={recordId} scope={scope} classroom={classroom} data={data} traits={traits} pickedId={recordId} opensEmail={opensEmail}
                                onPick={(id) => navigate(studentLink(studentId, `&view=record${id ? `&record=${id}` : ''}`), { replace: true })} reload={page.reload} />
                        )}
                        {view === 'support' && <Support classId={classroom.id} student={data.student} note={data.pattern ? patternText(data.pattern) : ''} />}
                        {view === 'everything' && <Everything key={show} data={data} classId={classroom.id} show={show} goalsLink={studentLink(studentId, '&view=goals')}
                            traits={traits} canChange={scope.canWritePlp && classroom.level === 'full'} reload={page.reload} />}
                    </>
                );
            }}
        </Loaded>
    );
}
