import { useCallback, useEffect, useState } from 'react';
import { HiOutlineExclamationTriangle, HiOutlinePrinter } from 'react-icons/hi2';
import { studentGrowthApi } from '../../api/studentGrowthApi';
import { printHtml } from '../../utils/printDocument';
import { errorText, useDates, useGrowth, useGrowthText, useRun } from './growthHooks';
import { Choices, Dialog, Field, Loaded, Picker } from './parts';
import { classText, startingNotes } from './utils/growthRules';

const KINDS = ['family', 'staff'];
const PERIODS = ['round', 'semester_1', 'semester_2', 'full_year'];
const MESSAGE_LIMIT = 400;
const HOME_LIMIT = 300;
const WAIT_MS = 500;

const Basics = ({ form, setForm }) => {
    const { t } = useGrowthText();
    const set = (key) => (value) => setForm((now) => ({ ...now, [key]: value }));
    return (
        <>
            <Choices label={t('pdf.who')} value={form.kind} onPick={set('kind')} options={KINDS.map((key) => [key, t(`pdf.kinds.${key}`)])} />
            <p className="sg-small">{t(`pdf.about.${form.kind}`)}</p>
            <div className="sg-row">
                <Picker label={t('pdf.time')} value={form.period} onChange={set('period')} options={PERIODS.map((key) => [key, t(`pdf.periods.${key}`)])} />
                <Picker label={t('pdf.language')} value={form.language} onChange={set('language')} options={[['en', 'English'], ['ar', 'العربية']]} />
            </div>
        </>
    );
};

const Preview = ({ html, busy }) => {
    const { t } = useGrowthText();
    return (
        <div className="sg-preview" aria-busy={busy}>
            {html ? <iframe title={t('pdf.preview')} srcDoc={html} sandbox="" /> : <p className="sg-waiting" role="status">{t('loading')}</p>}
        </div>
    );
};

const startForm = (language) => ({ kind: 'family', period: 'round', language: language.startsWith('ar') ? 'ar' : 'en' });

/** Loads the page again a moment after the last change, and drops older answers. */
const usePreview = (studentId, payload) => {
    const request = payload ? JSON.stringify(payload) : '';
    const [page, setPage] = useState({ request: '', html: '', notShown: 0, error: null });
    const [round, setRound] = useState(0);
    useEffect(() => {
        if (!request) return undefined;
        const abort = new AbortController();
        const timer = setTimeout(() => {
            studentGrowthApi.studentPdf(studentId, JSON.parse(request), abort.signal)
                .then((data) => { if (!abort.signal.aborted) setPage({ request, error: null, ...data }); })
                .catch((error) => { if (!abort.signal.aborted) setPage((now) => ({ ...now, request, error })); });
        }, WAIT_MS);
        return () => { clearTimeout(timer); abort.abort(); };
    }, [studentId, request, round]);
    return { ...page, busy: page.request !== request, retry: () => setRound((value) => value + 1) };
};

const NoteTicks = ({ notes, max, ticked, onChange }) => {
    const { t } = useGrowthText();
    const { day } = useDates();
    if (!notes.length) return <p className="sg-muted">{t('pdf.noNotes')}</p>;
    return (
        <fieldset className="sg-others is-tall">
            <legend className="sg-label">{t('pdf.notes', { count: max })}</legend>
            {notes.map((note) => {
                const isOn = ticked.includes(note.id);
                return (
                    <label key={note.id} className="sg-note-tick">
                        <input type="checkbox" checked={isOn} disabled={note.isTooLong || (!isOn && ticked.length >= max)}
                            onChange={() => onChange(isOn ? ticked.filter((id) => id !== note.id) : [...ticked, note.id])} />
                        <span>
                            <span dir="auto">{note.text}</span>
                            <span className="sg-small sg-block">{day(note.at)}{note.isTooLong && `. ${t('pdf.tooLong')}`}</span>
                            {note.names.length > 0 && (
                                <span className="sg-late sg-block"><HiOutlineExclamationTriangle size={16} aria-hidden="true" /> {t('pdf.names', { names: note.names.join(t('comma')) })}</span>
                            )}
                        </span>
                    </label>
                );
            })}
        </fieldset>
    );
};

const Words = ({ words, choices, onChange }) => {
    const { t } = useGrowthText();
    const field = (key, limit) => ({
        value: words[key], maxLength: limit, onChange: (event) => onChange({ ...words, [key]: event.target.value }),
        hint: t('pdf.letters', { used: words[key].length, limit })
    });
    return (
        <>
            <Field long label={t('pdf.message')} {...field('message', MESSAGE_LIMIT)} />
            <Field long label={t('pdf.homeHelp')} {...field('homeHelp', HOME_LIMIT)} />
            {!choices.canSave && <p className="sg-small">{t(choices.record?.status === 'locked' ? 'pdf.closed' : 'pdf.notSaved')}</p>}
        </>
    );
};

const StudentForm = ({ student, form, setForm, recordId, choices, reload }) => {
    const { t } = useGrowthText();
    const { busy, error, run } = useRun();
    const [ticks, setTicks] = useState({ period: '', ids: [] });
    const [typed, setTyped] = useState(null);
    const isFamily = form.kind === 'family';
    // Other notes belong to another time, so the ticks start again with it.
    const ticked = ticks.period === form.period ? ticks.ids : startingNotes(choices.notes, choices.maxNotes);
    const words = typed || { message: choices.message, homeHelp: choices.homeHelp };
    const isChanged = words.message !== choices.message || words.homeHelp !== choices.homeHelp;
    const page = usePreview(student.id, { ...form, ...(recordId ? { recordId } : {}), ...(isFamily ? { noteIds: ticked, ...words } : {}) });
    const save = () => studentGrowthApi.saveFamilyWords(student.id, { recordId: choices.record.id, ...words });
    const canSave = isFamily && choices.canSave && isChanged;
    const print = () => run(async () => {
        if (canSave) await save();
        await printHtml(page.html);
        if (canSave) reload();
    });
    return (
        <div className="sg-pdf">
            <div className="sg-pdf-form">
                <Basics form={form} setForm={setForm} />
                {isFamily && (
                    <>
                        <NoteTicks notes={choices.notes} max={choices.maxNotes} ticked={ticked} onChange={(ids) => setTicks({ period: form.period, ids })} />
                        <Words words={words} choices={choices} onChange={setTyped} />
                        <p className="sg-notice">{t('pdf.checkNames')}</p>
                    </>
                )}
                {page.error && (
                    <div className="sg-row" role="alert">
                        <p className="sg-error">{errorText(page.error, t)}</p>
                        <button type="button" className="sg-button" onClick={page.retry}>{t('retry')}</button>
                    </div>
                )}
                {error && <p role="alert" className="sg-error">{error}</p>}
                <div className="sg-row">
                    <button type="button" className="sg-button is-main" disabled={busy || page.busy || Boolean(page.error)} onClick={print}><HiOutlinePrinter size={20} aria-hidden="true" />{t('pdf.print')}</button>
                    {canSave && <button type="button" className="sg-button" disabled={busy} onClick={() => run(async () => { await save(); reload(); })}>{t('pdf.saveWords')}</button>}
                </div>
                <p className="sg-small">{t('pdf.howTo')}</p>
            </div>
            <Preview html={page.html} busy={page.busy} />
        </div>
    );
};

/** The Personal Learning Plan of one student, for the family or for staff. */
export function StudentPdf({ student, recordId = '', onClose }) {
    const { t, i18n } = useGrowthText();
    const [form, setForm] = useState(() => startForm(i18n.language));
    const load = useCallback((signal) => studentGrowthApi.pdfChoices(student.id, { period: form.period, ...(recordId ? { recordId } : {}) }, signal), [student.id, form.period, recordId]);
    const choices = useGrowth(load);
    // The last answer stays on the page while the next one loads, with the words typed so far.
    const [shown, setShown] = useState(null);
    if (choices.data && choices.data !== shown) setShown(choices.data);
    return (
        <Dialog wide title={t('pdf.title', { name: student.name })} onClose={onClose}>
            <Loaded state={{ ...choices, data: choices.data || (choices.error ? null : shown) }}>
                {(data) => <StudentForm student={student} form={form} setForm={setForm} recordId={recordId} choices={data} reload={choices.reload} />}
            </Loaded>
        </Dialog>
    );
}

/** One file with every student of the class. It is made when it is asked for, because it is long. */
export function ClassPdf({ classroom, onClose }) {
    const { t, i18n } = useGrowthText();
    const [form, setForm] = useState(() => startForm(i18n.language));
    const [made, setMade] = useState(null);
    const { busy, error, run } = useRun();
    const change = (next) => { setForm(next); setMade(null); };
    const make = () => run(async () => setMade(await studentGrowthApi.classPdf({ classId: classroom.id, ...form })));
    return (
        <Dialog wide={Boolean(made)} title={t('pdf.classTitle', { name: classText(classroom) })} onClose={onClose}>
            <div className={made ? 'sg-pdf' : undefined}>
                <div className="sg-pdf-form">
                    <Basics form={form} setForm={change} />
                    {form.kind === 'family' && <p className="sg-notice">{t('pdf.checkNames')}</p>}
                    {made && <p role="status"><strong>{t('pdf.students', { count: made.students })}</strong></p>}
                    {made && form.kind === 'family' && made.withoutComment.length > 0 && (
                        <details className="sg-details"><summary>{t('pdf.noComment', { count: made.withoutComment.length })}</summary><p>{made.withoutComment.join(t('comma'))}</p></details>
                    )}
                    {error && <p role="alert" className="sg-error">{error}</p>}
                    <div className="sg-row">
                        {made
                            ? <button type="button" className="sg-button is-main" disabled={busy} onClick={() => run(() => printHtml(made.html))}><HiOutlinePrinter size={20} aria-hidden="true" />{t('pdf.print')}</button>
                            : <button type="button" className="sg-button is-main" disabled={busy} onClick={make}>{t(busy ? 'loading' : 'pdf.make')}</button>}
                    </div>
                    {made && <p className="sg-small">{t('pdf.howTo')}</p>}
                </div>
                {made && <Preview html={made.html} busy={busy} />}
            </div>
        </Dialog>
    );
}
