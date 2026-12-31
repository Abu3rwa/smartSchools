import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { HiOutlineArrowLeft, HiOutlineClock, HiOutlineFlag, HiOutlinePlus, HiOutlineUsers } from 'react-icons/hi2';
import { studentGrowthApi } from '../../api/studentGrowthApi';
import supportService from '../../services/supportService';
import { useCanAskSupport, useDates, useGrowth, useGrowthText, useNoteLine, usePatternText } from './growthHooks';
import AskSupport from './AskSupport';
import GoalsView from './GoalsView';
import { Avatar, GoalTag, KindIcon, Loaded, Picker, Progress } from './parts';
import { KINDS, classText, timeline } from './utils/growthRules';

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

const Everything = ({ data, classId, show, goalsLink }) => {
    const { t } = useGrowthText();
    const { day, time } = useDates();
    const line = useNoteLine();
    const patternText = usePatternText();
    const [filter, setFilter] = useState(KINDS.includes(show) ? show : 'all');
    const rows = timeline(data.notes, data.goals, filter, data.familyNoteIds);
    const now = data.goals.filter((row) => row.status !== 'completed');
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
                                <li key={row.id}>
                                    <span className={`sg-dot is-${row.note.kind}`}><KindIcon kind={row.note.kind} /></span>
                                    <div>
                                        <div className="sg-between is-top">
                                            <strong className={`sg-ink-${row.note.kind}`}>{t(`kinds.${row.note.kind}`)}</strong>
                                            <span className="sg-small">{day(row.at)}{t('comma')}{time(row.at)}</span>
                                        </div>
                                        <p dir="auto">{row.note.text || t('noText')}</p>
                                        <p className="sg-small">{[line(row.note), row.note.author].filter(Boolean).join('. ')}</p>
                                        {row.note.originalText && (
                                            <details className="sg-details"><summary>{t('student.ownWords')}</summary><p dir="auto">{row.note.originalText}</p></details>
                                        )}
                                    </div>
                                </li>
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

export default function StudentView({ scope, classes, studentId, view, show, goalId, traits, studentLink, writeLink, backLink, onClass }) {
    const { t } = useGrowthText();
    const patternText = usePatternText();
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
                                    {['everything', 'goals', 'support'].map((key) => (
                                        <Link key={key} className="sg-chip is-round" aria-current={view === key ? 'page' : undefined} to={studentLink(studentId, `&view=${key}`)}>{t(`views.${key}`)}</Link>
                                    ))}
                                </nav>
                                {(scope.canWritePlp || scope.canManageBehavior) && <Link className="sg-button is-main" to={writeLink}><HiOutlinePlus size={18} aria-hidden="true" />{t('student.newNote')}</Link>}
                            </div>
                        </div>
                        {view === 'goals' && <GoalsView scope={scope} classroom={classroom} data={data} traits={traits} openedGoalId={goalId} reload={page.reload} />}
                        {view === 'support' && <Support classId={classroom.id} student={data.student} note={data.pattern ? patternText(data.pattern) : ''} />}
                        {view === 'everything' && <Everything key={show} data={data} classId={classroom.id} show={show} goalsLink={studentLink(studentId, '&view=goals')} />}
                    </>
                );
            }}
        </Loaded>
    );
}
