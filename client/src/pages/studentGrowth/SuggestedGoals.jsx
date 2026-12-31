import { useCallback, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { HiOutlineArrowLeft, HiOutlineCheck, HiOutlinePlus, HiOutlineXMark } from 'react-icons/hi2';
import { studentGrowthApi } from '../../api/studentGrowthApi';
import { errorText, useGrowth, useGrowthText } from './growthHooks';
import { Loaded, Picker } from './parts';
import { classText, dayInput, daysFromNow, endOfDay, firstTasks, newKey } from './utils/growthRules';

const GoalForm = ({ skill, classroom, subjectId, onGiven }) => {
    const { t } = useGrowthText();
    const id = useId();
    const notYet = skill.students.filter((row) => row.status === 'not_yet');
    const [title, setTitle] = useState(skill.name.slice(0, 200));
    const [chosen, setChosen] = useState((notYet.length ? notYet : skill.students).map((row) => row.id));
    const [tasks, setTasks] = useState(() => firstTasks(skill, t));
    const [draft, setDraft] = useState('');
    const [when, setWhen] = useState('14');
    const [day, setDay] = useState(daysFromNow(14));
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const key = useRef(newKey());
    const addTask = () => {
        if (!draft.trim() || tasks.length >= 12) return;
        setTasks([...tasks, draft.trim()]);
        setDraft('');
    };
    const give = async () => {
        if (!title.trim()) return setError(t('missing.goal'));
        setBusy(true);
        setError('');
        try {
            onGiven(await studentGrowthApi.giveGoal({
                classId: classroom.id, studentIds: chosen, kind: 'academic', title: title.trim(), subjectId, standardId: skill.id,
                checkInDate: endOfDay(when === 'day' ? day : daysFromNow(Number(when))),
                tasks: tasks.map((task) => ({ title: task.slice(0, 200) })), requestKey: key.current
            }));
        } catch (failure) {
            setError(errorText(failure, t));
            setBusy(false);
        }
        return undefined;
    };
    return (
        <section className="sg-card sg-main" aria-label={t('goals.goal')}>
            <div className="sg-field">
                <label className="sg-label" htmlFor={`${id}-goal`}>{t('goals.goal')}</label>
                <input id={`${id}-goal`} className="sg-input" dir="auto" maxLength={200} value={title} onChange={(event) => setTitle(event.target.value)} />
            </div>
            <div className="sg-field">
                <p className="sg-label">{t('suggest.who')}</p>
                <div className="sg-row" role="group" aria-label={t('suggest.who')}>
                    {skill.students.map((row) => {
                        const on = chosen.includes(row.id);
                        return (
                            <button key={row.id} type="button" className="sg-chip is-soft" aria-pressed={on} onClick={() => setChosen(on ? chosen.filter((other) => other !== row.id) : [...chosen, row.id])}>
                                {on && <HiOutlineCheck size={16} aria-hidden="true" />}{row.name}<span className="sg-small">{t(`levels.${row.status}`)}</span>
                            </button>
                        );
                    })}
                </div>
                {skill.withGoal.length > 0 && <p className="sg-small">{t('suggest.withGoal', { names: skill.withGoal.join(t('comma')) })}</p>}
                {skill.inSupport.length > 0 && <p className="sg-small">{t('suggest.inSupport', { names: skill.inSupport.join(t('comma')) })}</p>}
            </div>
            <div className="sg-field">
                <p className="sg-label">{t('suggest.tasks')}</p>
                <ul className="sg-tasks">
                    {tasks.map((task, index) => (
                        <li key={`${index}-${task}`} className="sg-between">
                            <span dir="auto">{task}</span>
                            <button type="button" className="sg-button is-icon is-plain" aria-label={t('suggest.removeTask', { name: task })} onClick={() => setTasks(tasks.filter((_, row) => row !== index))}><HiOutlineXMark size={18} aria-hidden="true" /></button>
                        </li>
                    ))}
                </ul>
                <div className="sg-row">
                    <input className="sg-input sg-grow" maxLength={200} aria-label={t('goals.newTask')} placeholder={t('goals.newTask')} value={draft}
                        onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); addTask(); } }} />
                    <button type="button" className="sg-button" disabled={!draft.trim()} onClick={addTask}><HiOutlinePlus size={18} aria-hidden="true" />{t('add')}</button>
                </div>
            </div>
            {error && <p role="alert" className="sg-error">{error}</p>}
            <div className="sg-save">
                <div className="sg-row">
                    <label className="sg-inline">{t('suggest.again')}
                        <select className="sg-select" value={when} onChange={(event) => setWhen(event.target.value)}>
                            <option value="14">{t('suggest.twoWeeks')}</option><option value="30">{t('suggest.month')}</option><option value="day">{t('suggest.day')}</option>
                        </select>
                    </label>
                    {when === 'day' && <input type="date" className="sg-input sg-date" aria-label={t('suggest.day')} min={dayInput(new Date())} value={day} onChange={(event) => setDay(event.target.value)} />}
                </div>
                <button type="button" className="sg-button is-main" disabled={busy || !chosen.length} onClick={give}>{busy ? t('saving') : t('suggest.give', { count: chosen.length })}</button>
            </div>
        </section>
    );
};

export default function SuggestedGoals({ classroom, backLink }) {
    const { t } = useGrowthText();
    const [subjectId, setSubjectId] = useState(classroom.subjects[0]?.id || '');
    const [pickedId, setPickedId] = useState('');
    const [said, setSaid] = useState('');
    const load = useCallback((signal) => studentGrowthApi.suggestedGoals(classroom.id, subjectId, signal), [classroom.id, subjectId]);
    const page = useGrowth(load);
    const given = (result) => {
        setSaid([
            result.given.length ? t('suggest.given', { count: result.given.length }) : '',
            ...result.skipped.map((row) => t(`skipped.${row.reason}`, { name: row.name }))
        ].filter(Boolean).join(' '));
        setPickedId('');
        page.reload();
    };
    return (
        <>
            <div className="sg-between">
                <div className="sg-name is-big">
                    <Link className="sg-button is-icon" to={backLink} aria-label={t('student.back')}><HiOutlineArrowLeft size={20} aria-hidden="true" className="sg-flip" /></Link>
                    <div><h2>{t('suggest.title')}</h2><p className="sg-muted">{t('suggest.from')}</p></div>
                </div>
                {classroom.subjects.length > 1 && (
                    <Picker label={t('goals.subject')} value={subjectId} onChange={(value) => { setSubjectId(value); setPickedId(''); setSaid(''); }} options={classroom.subjects.map((row) => [row.id, row.name])} />
                )}
            </div>
            {said && <p role="status" className="sg-good">{said}</p>}
            <Loaded state={page} empty={page.data && !page.data.skills.some((row) => row.students.length) ? t('suggest.none', { name: classText(classroom) }) : ''}>
                {(data) => {
                    const skills = data.skills.filter((row) => row.students.length);
                    const skill = skills.find((row) => row.id === pickedId) || skills[0];
                    const count = (row, status) => row.students.filter((entry) => entry.status === status).length;
                    return (
                        <div className="sg-columns is-skills">
                            <div className="sg-card sg-skills" role="group" aria-label={t('suggest.skills')}>
                                {skills.map((row) => (
                                    <button key={row.id} type="button" aria-pressed={row.id === skill.id} onClick={() => { setPickedId(row.id); setSaid(''); }}>
                                        <strong dir="auto">{row.name}</strong>
                                        <span className="sg-small">
                                            {['not_yet', 'almost'].filter((status) => count(row, status)).map((status) => t('suggest.levelCount', { count: count(row, status), level: t(`levels.${status}`) })).join(t('comma'))}
                                        </span>
                                    </button>
                                ))}
                            </div>
                            <GoalForm key={`${skill.id}-${skill.students.length}`} skill={skill} classroom={classroom} subjectId={subjectId} onGiven={given} />
                        </div>
                    );
                }}
            </Loaded>
        </>
    );
}
