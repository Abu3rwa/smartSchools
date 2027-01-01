import { Suspense, lazy, useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { HiOutlineFlag, HiOutlinePrinter } from 'react-icons/hi2';
import { studentGrowthApi } from '../../api/studentGrowthApi';
import { useDates, useGrowth, useGrowthText } from './growthHooks';
import { Avatar, KindIcon, Loaded, MoreMenu, Progress } from './parts';
import { CLASS_TOOLS, KINDS, dueState } from './utils/growthRules';

const ClassPdf = lazy(() => import('./PdfDialog').then((file) => ({ default: file.ClassPdf })));

const Goal = ({ goal }) => {
    const { t } = useGrowthText();
    if (!goal) return <span className="sg-small">{t('noGoal')}</span>;
    return <div className="sg-goal-cell"><span dir="auto">{goal.title}</span><Progress done={goal.done} total={goal.total} short /></div>;
};

export default function StudentsTab({ classroom, canSuggest, studentLink, toolLink, picker }) {
    const { t } = useGrowthText();
    const { day } = useDates();
    const [term, setTerm] = useState('');
    const [printing, setPrinting] = useState(false);
    const load = useCallback((signal) => studentGrowthApi.students(classroom.id, signal), [classroom.id]);
    const page = useGrowth(load);
    const words = term.trim().toLowerCase();

    return (
        <>
            <div className="sg-between">
                <div className="sg-row sg-grow">
                    {picker}
                    <input type="search" className="sg-input sg-find" aria-label={t('findStudent')} placeholder={t('findStudent')} value={term} onChange={(event) => setTerm(event.target.value)} />
                </div>
                <div className="sg-row">
                    {canSuggest && <Link className="sg-button" to={toolLink('suggested')}><HiOutlineFlag size={18} aria-hidden="true" />{t('suggest.title')}</Link>}
                    {classroom.level === 'full' && <button type="button" className="sg-button" onClick={() => setPrinting(true)}><HiOutlinePrinter size={18} aria-hidden="true" />{t('pdf.classButton')}</button>}
                    {classroom.level === 'full' && (
                        <MoreMenu label={t('round.more')} text={t('more')} items={CLASS_TOOLS.map((key) => ({ key, text: t(`round.tools.${key}`), to: toolLink(key) }))} />
                    )}
                </div>
            </div>
            {printing && <Suspense fallback={null}><ClassPdf classroom={classroom} onClose={() => setPrinting(false)} /></Suspense>}
            <Loaded state={page} empty={page.data?.students.length === 0 ? t('noStudents') : ''}>
                {({ students }) => {
                    const shown = students.filter((row) => !words || `${row.name} ${row.code || ''}`.toLowerCase().includes(words));
                    if (!shown.length) return <div className="sg-card sg-message"><p>{t('noStudent')}</p></div>;
                    return (
                        <div className="sg-card sg-table">
                            <table>
                                <thead>
                                    <tr>{['student', 'notes', 'character', 'academic', 'next'].map((key) => <th key={key} scope="col">{t(`columns.${key}`)}</th>)}</tr>
                                </thead>
                                <tbody>
                                    {shown.map((row) => (
                                        <tr key={row.id}>
                                            <th scope="row"><span className="sg-name"><Avatar name={row.name} /><Link to={studentLink(row.id)}>{row.name}</Link></span></th>
                                            <td data-label={t('columns.notes')}>
                                                <span className="sg-counts">
                                                    {KINDS.filter((kind) => kind !== 'reflection' || row.notes.reflection > 0).map((kind) => (
                                                        <span key={kind} className={row.notes[kind] ? `is-${kind}` : 'is-none'} title={t(`kinds.${kind}`)}>
                                                            <KindIcon kind={kind} size={18} />{row.notes[kind]}<span className="sg-hidden"> {t(`kinds.${kind}`)}</span>
                                                        </span>
                                                    ))}
                                                </span>
                                            </td>
                                            <td data-label={t('columns.character')}><Goal goal={row.character} /></td>
                                            <td data-label={t('columns.academic')}><Goal goal={row.academic} /></td>
                                            <td data-label={t('columns.next')}>
                                                <span className={row.next.key === 'none' ? 'sg-muted' : row.next.key === 'late' || dueState(row.next.at) === 'late' ? 'sg-late' : 'sg-strong'}>
                                                    {t(`next.${row.next.key}`)}
                                                </span>
                                                {row.next.at && ['problem', 'late', 'check'].includes(row.next.key) && <span className="sg-small sg-block">{day(row.next.at)}</span>}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    );
                }}
            </Loaded>
        </>
    );
}
