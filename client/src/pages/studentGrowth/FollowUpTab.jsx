import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { HiOutlineCheck, HiOutlineChatBubbleLeftRight } from 'react-icons/hi2';
import { studentGrowthApi } from '../../api/studentGrowthApi';
import { selectUser } from '../../store/slices/authSlice';
import BehaviorRecordDetail from '../behavior/BehaviorManagementPage/BehaviorRecordDetail';
import { behaviorError, behaviorLogApi } from '../behavior/BehaviorManagementPage/behaviorLogApi';
import { IncidentDetail } from '../behavior/BehaviorManagementPage/consequences/IncidentLedgerPanel';
import '../behavior/BehaviorManagementPage/behaviorLog.css';
import { errorText, placeName, useDates, useGrowth, useGrowthText, usePatternText } from './growthHooks';
import AskSupport from './AskSupport';
import { Avatar, GoalTag, KindTag, Loaded } from './parts';
import { dueState } from './utils/growthRules';

const KIND_BY_TYPE = { positive_example: 'positive', observation: 'observation', reflection: 'reflection', incident: 'problem' };

const Section = ({ id, title, count, children }) => (
    <section className="sg-card sg-list-card" aria-labelledby={id}>
        <div className="sg-section-head"><h2 id={id}>{title}</h2><span className="sg-muted">{count}</span></div>
        <ul>{children}</ul>
    </section>
);

const Due = ({ at }) => {
    const { t } = useGrowthText();
    const { day } = useDates();
    const state = dueState(at);
    if (!state) return <p className="sg-small">{t('due.none')}</p>;
    return <p className={state === 'late' ? 'sg-late' : 'sg-small'}>{t(`due.${state}`, { date: day(at) })}</p>;
};

const TraitCheck = ({ note, traits, onDone }) => {
    const { t } = useGrowthText();
    const [changing, setChanging] = useState(!note.trait);
    const [traitId, setTraitId] = useState(note.trait?.id || '');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const confirm = async (choice) => {
        setBusy(true);
        setError('');
        try {
            await studentGrowthApi.confirmNote(note.id, choice || null);
            onDone();
        } catch (failure) {
            setError(errorText(failure, t));
            setBusy(false);
        }
    };
    return (
        <div className="sg-row sg-acts">
            {changing ? (
                <>
                    <select className="sg-select" aria-label={t('write.trait')} value={traitId} onChange={(event) => setTraitId(event.target.value)}>
                        <option value="">{t('write.noTrait')}</option>
                        {traits.map((row) => <option key={row._id} value={row._id}>{row.name}</option>)}
                    </select>
                    <button type="button" className="sg-button is-main" disabled={busy} onClick={() => confirm(traitId)}>{t('save')}</button>
                </>
            ) : (
                <>
                    <button type="button" className="sg-button is-main" disabled={busy} onClick={() => confirm(note.trait.id)}>
                        <HiOutlineCheck size={18} aria-hidden="true" />{note.trait.name}
                    </button>
                    <button type="button" className="sg-button" disabled={busy} onClick={() => setChanging(true)}>{t('change')}</button>
                </>
            )}
            {error && <p role="alert" className="sg-error">{error}</p>}
        </div>
    );
};

export default function FollowUpTab({ classId, traits, studentLink, onCount }) {
    const { t, i18n } = useGrowthText();
    const patternText = usePatternText();
    const user = useSelector(selectUser);
    const load = useCallback((signal) => studentGrowthApi.followUp(classId, signal).then((data) => {
        onCount(data.problems.length);
        return data;
    }), [classId, onCount]);
    const page = useGrowth(load);
    const [opened, setOpened] = useState(null);
    const [formalId, setFormalId] = useState(null);
    const [busyId, setBusyId] = useState('');
    const [errors, setErrors] = useState({});
    const isAdmin = [user?.role, ...(user?.roles || [])].some((role) => ['super_admin', 'admin', 'department_principal', 'behavior_manager'].includes(role));

    const finish = async (entry) => {
        setBusyId(entry.id);
        setErrors((now) => ({ ...now, [entry.id]: '' }));
        try {
            await behaviorLogApi.action(entry.id, 'follow-up', { note: '' });
            page.reload();
        } catch (error) {
            setErrors((now) => ({ ...now, [entry.id]: behaviorError(error, (key, options) => t(`behaviorConsequences:${key}`, options)) }));
        } finally {
            setBusyId('');
        }
    };

    const goalLink = (row) => studentLink(row.studentId, `&view=goals&goal=${row.goalId}`, row.classId);
    const people = (rows, pick) => new Set(rows.map(pick)).size;

    return (
        <>
            <Loaded state={page}>
                {({ problems, patterns, work, notes }) => (problems.length + patterns.length + work.length + notes.length === 0
                    ? <div className="sg-card sg-message"><p>{t('follow.nothing')}</p></div>
                    : (
                        <>
                            {problems.length > 0 && (
                                <Section id="sg-now" title={t('follow.now')} count={t('countStudents', { count: people(problems, (row) => row.student?.id) })}>
                                    {problems.map((row) => (
                                        <li key={row.id}>
                                            <Avatar name={row.student?.name} size={44} />
                                            <div className="sg-what">
                                                <div className="sg-row is-tight">
                                                    <Link to={studentLink(row.student?.id, '', row.classId)}>{row.student?.name}</Link>
                                                    <KindTag kind="problem" />
                                                    {row.review?.status === 'pending' && <span className="sg-tag is-wait">{t('follow.review')}</span>}
                                                </div>
                                                <p dir="auto">{row.notes || t(`behaviorConsequences:behaviorLog.categories.${row.category}`, { defaultValue: row.category })}</p>
                                                {row.place && <p className="sg-small">{placeName(row.place, i18n.language)}</p>}
                                            </div>
                                            <div className="sg-step">
                                                <p>{row.followUpAction || t('steps.talk')}</p>
                                                <Due at={row.followUpDate} />
                                            </div>
                                            <div className="sg-row sg-acts">
                                                <button type="button" className="sg-button is-main" disabled={busyId === row.id || row.review?.status === 'pending' || row.source === 'formal'} onClick={() => finish(row)}>
                                                    <HiOutlineCheck size={18} aria-hidden="true" />{t('done')}
                                                </button>
                                                <button type="button" className="sg-button" onClick={() => (row.source === 'formal' ? setFormalId(row.formalCase?.id || row.id.slice(7)) : setOpened(row))}>
                                                    <HiOutlineChatBubbleLeftRight size={18} aria-hidden="true" />{t(row.review?.status === 'pending' ? 'open' : 'messageFamily')}
                                                </button>
                                                {errors[row.id] && <p role="alert" className="sg-error">{errors[row.id]}</p>}
                                            </div>
                                        </li>
                                    ))}
                                </Section>
                            )}
                            {patterns.length > 0 && (
                                <Section id="sg-see" title={t('follow.pattern')} count={t('countStudents', { count: patterns.length })}>
                                    {patterns.map((row) => (
                                        <li key={row.student.id}>
                                            <Avatar name={row.student.name} size={44} />
                                            <div className="sg-what">
                                                <Link to={studentLink(row.student.id, '', row.classId)}>{row.student.name}</Link>
                                                <p>{patternText(row)}</p>
                                            </div>
                                            <div className="sg-row sg-acts">
                                                <AskSupport main classId={row.classId} studentId={row.student.id} note={patternText(row)} />
                                                <Link className="sg-button" to={studentLink(row.student.id, '&show=problem', row.classId)}>{t('follow.allNotes')}</Link>
                                            </div>
                                        </li>
                                    ))}
                                </Section>
                            )}
                            {work.length > 0 && (
                                <Section id="sg-work" title={t('follow.work')} count={t('countStudents', { count: people(work, (row) => row.studentId) })}>
                                    {work.map((row) => (
                                        <li key={`${row.step}-${row.goalId}-${row.task?.id || ''}`}>
                                            <Avatar name={row.studentName} size={44} />
                                            <div className="sg-what">
                                                <div className="sg-row is-tight">
                                                    <Link to={studentLink(row.studentId, '', row.classId)}>{row.studentName}</Link>
                                                    <GoalTag kind={row.kind} long />
                                                </div>
                                                <p dir="auto">{t(`follow.${row.step}Text`, { title: row.task?.title || row.goalTitle })}</p>
                                            </div>
                                            <div className="sg-step"><p>{t(`next.${row.step}`)}</p>{row.step !== 'read' && <Due at={row.at} />}</div>
                                            <div className="sg-row sg-acts">
                                                <Link className="sg-button is-main" to={goalLink(row)}>{t(row.step === 'check' ? 'follow.openGoal' : 'follow.openTask')}</Link>
                                                {row.step === 'late' && <Link className="sg-button" to={studentLink(row.studentId, `&view=record&record=${row.recordId}&open=email`, row.classId)}>{t('messageFamily')}</Link>}
                                            </div>
                                        </li>
                                    ))}
                                </Section>
                            )}
                            {notes.length > 0 && (
                                <Section id="sg-check" title={t('follow.check')} count={t('countNotes', { count: notes.length })}>
                                    {notes.map((row) => (
                                        <li key={row.id}>
                                            <Avatar name={row.student.name} size={44} />
                                            <div className="sg-what">
                                                <div className="sg-row is-tight">
                                                    <Link to={studentLink(row.student.id, '', row.classId)}>{row.student.name}</Link>
                                                    <KindTag kind={KIND_BY_TYPE[row.type] || 'observation'} />
                                                </div>
                                                <p dir="auto">{row.text}</p>
                                            </div>
                                            <div className="sg-step">
                                                <p>{t('follow.whichTrait')}</p>
                                                {row.trait && <p className="sg-small">{t('follow.suggested', { name: row.trait.name })}</p>}
                                            </div>
                                            <TraitCheck note={row} traits={traits} onDone={page.reload} />
                                        </li>
                                    ))}
                                </Section>
                            )}
                        </>
                    ))}
            </Loaded>
            {opened && (
                <BehaviorRecordDetail
                    entry={opened}
                    onClose={() => setOpened(null)}
                    onChanged={page.reload}
                    onFormal={(incidentId) => { setOpened(null); setFormalId(incidentId); }}
                />
            )}
            {formalId && <IncidentDetail incidentId={formalId} isAdmin={isAdmin} onClose={() => setFormalId(null)} onChanged={page.reload} />}
        </>
    );
}
