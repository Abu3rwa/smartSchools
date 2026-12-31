import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
    HiOutlineLockClosed, HiOutlineMagnifyingGlass, HiOutlineMicrophone, HiOutlinePlus, HiOutlineSparkles, HiOutlineStop, HiOutlineUsers, HiOutlineXMark
} from 'react-icons/hi2';
import { studentGrowthApi } from '../../api/studentGrowthApi';
import timetableService from '../../services/timetableService';
import { errorText, useDates, useGrowth, useGrowthText, useNoteLine } from './growthHooks';
import ProblemFields from './ProblemFields';
import { Choices, KindIcon, Loaded } from './parts';
import { useDictation } from './useDictation';
import { KINDS, canWriteKind, classText, daysFromNow, defaultVisibility, endOfDay, isFocusTrait, missingPart, newKey } from './utils/growthRules';

const MAX_TEXT = 1000;

const blankProblem = (places) => ({
    category: '', severity: 'minor', location: (places.find((row) => row.key === 'classroom') || places[0])?.key || '',
    step: 'talk', ownStep: '', day: daysFromNow(2), when: '', others: []
});

const StudentPicker = ({ students, chosen, onAdd }) => {
    const { t } = useGrowthText();
    const [open, setOpen] = useState(false);
    const [term, setTerm] = useState('');
    const left = students.filter((row) => !chosen.includes(row.id) && row.name.toLowerCase().includes(term.trim().toLowerCase()));
    return (
        <>
            <button type="button" className="sg-button is-round is-dashed" aria-expanded={open} onClick={() => setOpen(!open)}>
                <HiOutlinePlus size={18} aria-hidden="true" />{t('write.addStudent')}
            </button>
            {open && (
                <div className="sg-pick-student" onKeyDown={(event) => { if (event.key === 'Escape') setOpen(false); }}>
                    <input
                        type="search"
                        className="sg-input"
                        autoFocus
                        aria-label={t('findStudent')}
                        placeholder={t('findStudent')}
                        value={term}
                        onChange={(event) => setTerm(event.target.value)}
                        onKeyDown={(event) => {
                            if (event.key !== 'Enter' || !left.length) return;
                            event.preventDefault();
                            onAdd(left[0].id);
                            setTerm('');
                        }}
                    />
                    <div className="sg-pick-list">
                        {left.map((row) => (
                            <button key={row.id} type="button" className="sg-chip" onClick={() => { onAdd(row.id); setTerm(''); }}>{row.name}</button>
                        ))}
                        {!left.length && <p className="sg-muted">{t('noStudent')}</p>}
                    </div>
                </div>
            )}
        </>
    );
};

const Feed = ({ notes, title, studentLink }) => {
    const { t } = useGrowthText();
    const { time } = useDates();
    const line = useNoteLine();
    const [kind, setKind] = useState('all');
    const [term, setTerm] = useState(null);
    const count = (key) => (key === 'all' ? notes.length : notes.filter((row) => row.kind === key).length);
    const words = (term || '').trim().toLowerCase();
    const shown = notes.filter((row) => (kind === 'all' || row.kind === kind)
        && (!words || `${row.student?.name} ${row.text}`.toLowerCase().includes(words)));
    return (
        <section className="sg-card" aria-labelledby="sg-today">
            <div className="sg-between">
                <h2 id="sg-today">{title}</h2>
                <button type="button" className="sg-button is-icon" aria-label={t('write.search')} aria-expanded={term !== null} onClick={() => setTerm(term === null ? '' : null)}>
                    <HiOutlineMagnifyingGlass size={20} aria-hidden="true" />
                </button>
            </div>
            {term !== null && (
                <input type="search" className="sg-input" autoFocus aria-label={t('write.search')} placeholder={t('write.search')} value={term} onChange={(event) => setTerm(event.target.value)} />
            )}
            <div className="sg-row is-tight" role="group" aria-label={t('show')}>
                {['all', ...KINDS].map((key) => (
                    <button key={key} type="button" className="sg-chip is-round" aria-pressed={kind === key} onClick={() => setKind(key)}>
                        {t(key === 'all' ? 'all' : `kinds.${key}`)} {count(key)}
                    </button>
                ))}
            </div>
            {shown.length === 0
                ? <p className="sg-muted">{t(notes.length ? 'write.noMatch' : 'write.noNotes')}</p>
                : (
                    <ul className="sg-notes">
                        {shown.map((note) => (
                            <li key={note.id}>
                                <span className={`sg-dot is-${note.kind}`}><KindIcon kind={note.kind} /></span>
                                <div>
                                    <div className="sg-between is-top">
                                        <Link to={studentLink(note.student?.id)}>{note.student?.name}</Link>
                                        <span className="sg-small">{time(note.at)}</span>
                                    </div>
                                    <p dir="auto">{note.text || t('noText')}</p>
                                    <p className="sg-small"><span className="sg-hidden">{t(`kinds.${note.kind}`)}. </span>{line(note)}</p>
                                </div>
                            </li>
                        ))}
                    </ul>
                )}
        </section>
    );
};

export default function WriteTab({ scope, classroom, traits, about, studentLink }) {
    const { t, i18n } = useGrowthText();
    const id = useId();
    const load = useCallback((signal) => studentGrowthApi.write(classroom.id, signal), [classroom.id]);
    const page = useGrowth(load);
    const places = useMemo(() => scope.places.filter((row) => row.isActive), [scope.places]);

    const [text, setText] = useState('');
    const [original, setOriginal] = useState('');
    const [chosen, setChosen] = useState(about ? [about] : []);
    // A supervisor can only write about a problem.
    const firstKind = scope.canWritePlp ? 'positive' : 'problem';
    const [kind, setKind] = useState(firstKind);
    const [traitId, setTraitId] = useState('');
    const [visibility, setVisibility] = useState(defaultVisibility(firstKind));
    const [problem, setProblem] = useState(() => blankProblem(places));
    const [suggested, setSuggested] = useState(null);
    const [sameName, setSameName] = useState([]);
    const [reading, setReading] = useState(false);
    const [saving, setSaving] = useState(false);
    const [message, setMessage] = useState(null);
    const [openLessons, setOpenLessons] = useState([]);
    const box = useRef(null);
    // One key for each student, kept until that note is saved, so a second try
    // after a lost connection never saves the note twice.
    const keys = useRef({});

    useEffect(() => {
        if (scope.isAdmin) return undefined;
        let active = true;
        const check = () => timetableService.getCurrentPeriod(new Date().getTimezoneOffset())
            .then((result) => { if (active) setOpenLessons(result?.data?.classes || []); })
            .catch(() => {});
        check();
        const timer = window.setInterval(check, 60000);
        return () => { active = false; window.clearInterval(timer); };
    }, [scope.isAdmin]);

    const dirty = Boolean(text.trim());
    useEffect(() => {
        if (!dirty) return undefined;
        const warn = (event) => { event.preventDefault(); event.returnValue = ''; };
        window.addEventListener('beforeunload', warn);
        return () => window.removeEventListener('beforeunload', warn);
    }, [dirty]);

    const students = page.data?.students || [];
    const nameOf = (studentId) => students.find((row) => row.id === studentId)?.name || '';
    const addStudent = (studentId) => {
        setMessage(null);
        setSameName((rows) => rows.filter((row) => !row.studentIds.includes(studentId)));
        setChosen((now) => (now.includes(studentId) ? now : [...now, studentId]));
    };
    const pickKind = (next) => {
        setKind(next);
        setVisibility(defaultVisibility(next));
        setMessage(null);
    };

    const latest = useRef('');
    useEffect(() => { latest.current = text; }, [text]);

    const read = async () => {
        const draft = latest.current.trim();
        if (!draft) return setMessage({ tone: 'error', text: t('missing.text') });
        setReading(true);
        setMessage(null);
        try {
            const result = await studentGrowthApi.readDraft({ classId: classroom.id, text: draft });
            // The teacher kept writing: their newer words win.
            if (latest.current.trim() !== draft) return undefined;
            if (result.text !== draft) {
                setOriginal((now) => now || draft);
                setText(result.text);
            }
            setChosen((now) => (now.length ? now : result.studentIds));
            setSameName(result.sameName);
            if (result.kind) pickKind(result.kind);
            if (result.traitId && result.kind !== 'problem') setTraitId(result.traitId);
            setSuggested(result.traitId ? { traitId: result.traitId, confidence: result.confidence, reason: result.reason } : null);
            setMessage({ tone: 'info', text: t('write.readDone') });
        } catch (error) {
            setMessage({ tone: 'error', text: `${errorText(error, t)} ${t('write.stillHere')}` });
        } finally {
            setReading(false);
        }
        return undefined;
    };

    const dictation = useDictation({
        language: i18n.language,
        onText: (words) => setText((now) => `${now}${now && !/\s$/.test(now) ? ' ' : ''}${words}`.slice(0, MAX_TEXT)),
        onEnd: () => window.setTimeout(read, 0)
    });

    const isProblem = kind === 'problem';
    const asksBehavior = isProblem && scope.behaviorEnabled;
    const allowed = canWriteKind({ scope, classroom, kind, openLessons });
    const lesson = openLessons.find((row) => row._id === classroom.id && row.canCapture);

    const problemBody = () => ({
        category: problem.category,
        severity: problem.severity,
        location: problem.location,
        followUp: problem.step !== 'none',
        ...(problem.step === 'none' ? {} : {
            followUpAction: (problem.step === 'own' ? problem.ownStep.trim() : '') || t(`steps.${problem.step === 'own' ? 'talk' : problem.step}`),
            ...(endOfDay(problem.day) ? { followUpDate: endOfDay(problem.day) } : {})
        }),
        ...(problem.when ? { occurredAt: new Date(problem.when).toISOString() } : {})
    });

    const save = async (event) => {
        event?.preventDefault();
        if (saving || dictation.listening) return;
        const missing = missingPart({ text, studentIds: chosen, kind: asksBehavior ? kind : (isProblem ? 'observation' : kind), problem });
        if (missing) {
            setMessage({ tone: 'error', text: t(`missing.${missing}`) });
            if (missing === 'text') box.current?.focus();
            return;
        }
        setSaving(true);
        setMessage(null);
        const saved = [];
        let failure = null;
        for (const studentId of chosen) {
            keys.current[studentId] ||= newKey();
            try {
                await studentGrowthApi.saveNote({
                    classId: classroom.id,
                    studentId,
                    kind,
                    text: text.trim(),
                    ...(original && original !== text.trim() ? { originalText: original } : {}),
                    ...(isProblem ? {} : { traitId: traitId || null, visibility }),
                    ...(lesson?.periodId ? { periodId: lesson.periodId } : {}),
                    tzOffset: new Date().getTimezoneOffset(),
                    ...(suggested && !isProblem && suggested.traitId === traitId
                        ? { suggested: { confidence: suggested.confidence, reason: suggested.reason } } : {}),
                    ...(asksBehavior ? { problem: { ...problemBody(), otherStudents: problem.others.filter((other) => other !== studentId) } } : {}),
                    requestKey: keys.current[studentId]
                });
                delete keys.current[studentId];
                saved.push(studentId);
            } catch (error) {
                failure ||= error;
            }
        }
        setSaving(false);
        if (saved.length) page.reload();
        if (failure) {
            // Saved students leave the list; the rest wait for another try.
            setChosen((now) => now.filter((studentId) => !saved.includes(studentId)));
            setMessage({ tone: 'error', text: `${errorText(failure, t)} ${t('write.stillHere')}` });
            return;
        }
        setMessage({ tone: 'good', text: t('write.saved', { names: saved.map(nameOf).join(t('comma')) }) });
        setText('');
        setOriginal('');
        setChosen([]);
        setSuggested(null);
        setSameName([]);
        setTraitId('');
        setProblem(blankProblem(places));
        setKind(firstKind);
        setVisibility(defaultVisibility(firstKind));
        box.current?.focus();
    };

    const goes = asksBehavior ? 'goes.both' : 'goes.plp';
    const reads = isProblem ? 'reads.problem' : `reads.${visibility}`;
    const className = classText(classroom);

    return (
        <div className="sg-columns">
            <form className="sg-card sg-main" aria-labelledby={`${id}-new`} onSubmit={save}>
                <h2 id={`${id}-new`}>{t('write.title')}</h2>
                <div className="sg-note-box">
                    <textarea
                        ref={box}
                        rows={3}
                        dir={text ? 'auto' : undefined}
                        maxLength={MAX_TEXT}
                        aria-label={t('write.note')}
                        placeholder={t('write.placeholder')}
                        value={text}
                        onChange={(event) => { setText(event.target.value); setMessage(null); }}
                        onKeyDown={(event) => { if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) save(event); }}
                    />
                    <div className="sg-row">
                        <button
                            type="button"
                            className={`sg-button is-speak${dictation.listening ? ' is-on' : ''}`}
                            aria-pressed={dictation.listening}
                            disabled={reading || saving}
                            onClick={() => (dictation.listening ? dictation.stop() : dictation.start({ onDevice: isProblem }))}
                        >
                            {dictation.listening ? <HiOutlineStop size={22} aria-hidden="true" /> : <HiOutlineMicrophone size={22} aria-hidden="true" />}
                            {t(dictation.listening ? 'write.stop' : 'write.speak')}
                        </button>
                        <button type="button" className="sg-button" disabled={!dirty || reading || saving || dictation.listening} onClick={read}>
                            <HiOutlineSparkles size={18} aria-hidden="true" />{t(reading ? 'write.reading' : 'write.fix')}
                        </button>
                        {original && original !== text && (
                            <button type="button" className="sg-button is-plain" onClick={() => { setText(original); setOriginal(''); }}>{t('write.myWords')}</button>
                        )}
                        <span className="sg-small sg-end">{t('write.kept')}</span>
                    </div>
                    {dictation.listening && <p role="status" className="sg-listening">{t('write.listening')}</p>}
                    {dictation.problem && <p role="alert" className="sg-error">{t(`speech.${dictation.problem}`)}</p>}
                </div>

                <div className="sg-field">
                    <p className="sg-label">{t('write.who')}</p>
                    <div className="sg-row">
                        {chosen.filter(nameOf).map((studentId) => (
                            <span key={studentId} className="sg-person">
                                {nameOf(studentId)}
                                <button type="button" aria-label={t('write.remove', { name: nameOf(studentId) })} onClick={() => setChosen(chosen.filter((row) => row !== studentId))}>
                                    <HiOutlineXMark size={16} aria-hidden="true" />
                                </button>
                            </span>
                        ))}
                        <StudentPicker students={students} chosen={chosen} onAdd={addStudent} />
                    </div>
                    {sameName.map((row) => (
                        <div key={row.name} className="sg-row">
                            <span className="sg-muted">{t('write.which', { name: row.name })}</span>
                            {row.studentIds.map((studentId) => (
                                <button key={studentId} type="button" className="sg-chip" onClick={() => addStudent(studentId)}>{nameOf(studentId)}</button>
                            ))}
                        </div>
                    ))}
                </div>

                <div className="sg-field">
                    <p className="sg-label">{t('write.kind')}</p>
                    <div className="sg-kinds" role="group" aria-label={t('write.kind')}>
                        {KINDS.map((key) => (
                            <button key={key} type="button" className={`sg-kind is-${key}`} aria-pressed={kind === key} onClick={() => pickKind(key)}>
                                <KindIcon kind={key} size={24} />{t(`kinds.${key}`)}
                            </button>
                        ))}
                    </div>
                </div>

                {asksBehavior && (
                    <ProblemFields problem={problem} onChange={setProblem} places={places} others={students.filter((row) => !chosen.includes(row.id))} />
                )}
                {!isProblem && (
                    <div className="sg-pair">
                        <div className="sg-field">
                            <label className="sg-label" htmlFor={`${id}-trait`}>{t('write.trait')}</label>
                            <select id={`${id}-trait`} className="sg-select" value={traitId} onChange={(event) => setTraitId(event.target.value)}>
                                <option value="">{t('write.noTrait')}</option>
                                {traits.map((row) => (
                                    <option key={row._id} value={row._id}>{isFocusTrait(row) ? t('focusTrait', { name: row.name }) : row.name}</option>
                                ))}
                            </select>
                        </div>
                        <div className="sg-field">
                            <p className="sg-label">{t('write.readers')}</p>
                            <Choices
                                label={t('write.readers')}
                                value={visibility}
                                onPick={setVisibility}
                                options={[
                                    ['staff', t('readers.staff'), <HiOutlineLockClosed key="i" size={18} aria-hidden="true" />],
                                    ['family', t('readers.family'), <HiOutlineUsers key="i" size={18} aria-hidden="true" />]
                                ]}
                            />
                        </div>
                    </div>
                )}

                {!allowed && (
                    <p className="sg-notice" role="status">
                        {t(!scope.canWritePlp ? 'write.readOnly' : scope.behaviorEnabled ? 'write.closed' : 'write.closedAll', { name: className })}
                    </p>
                )}
                <div className="sg-save">
                    {message && <p className={`sg-said sg-${message.tone}`} role={message.tone === 'error' ? 'alert' : 'status'}>{message.text}</p>}
                    <p role="status"><strong>{t(goes)}</strong><br />{t(reads)}</p>
                    <button type="submit" className="sg-button is-main" disabled={!allowed || saving || reading || dictation.listening}>
                        {t(saving ? 'saving' : 'write.save')}
                    </button>
                </div>
            </form>

            <div className="sg-side">
                <Loaded state={page}>
                    {(data) => (
                        <>
                            {data.withoutNote.length > 0 && (
                                <section className="sg-card is-small" aria-labelledby="sg-quiet">
                                    <h2 id="sg-quiet">{t('write.quiet')}</h2>
                                    <div className="sg-row is-tight sg-quiet">
                                        {data.withoutNote.filter((row) => !chosen.includes(row.id)).map((row) => (
                                            <button key={row.id} type="button" className="sg-button is-round" onClick={() => addStudent(row.id)}>
                                                <HiOutlinePlus size={16} aria-hidden="true" />{row.name}
                                            </button>
                                        ))}
                                    </div>
                                </section>
                            )}
                            <Feed notes={data.today} title={t('write.today', { name: className })} studentLink={studentLink} />
                        </>
                    )}
                </Loaded>
            </div>
        </div>
    );
}
