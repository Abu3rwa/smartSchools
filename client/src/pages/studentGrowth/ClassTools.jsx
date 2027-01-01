import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { HiOutlineArrowDownTray, HiOutlineArrowLeft } from 'react-icons/hi2';
import { studentGrowthApi } from '../../api/studentGrowthApi';
import { useGrowth, useGrowthText, useRun } from './growthHooks';
import { Avatar, Loaded, Picker } from './parts';
import { classText } from './utils/growthRules';

const nameOf = (row) => [row?.firstName, row?.lastName].filter(Boolean).join(' ');

const StartRound = ({ scope, classroom, round, traits, onDone }) => {
    const { t } = useGrowthText();
    const [traitId, setTraitId] = useState('');
    const { busy, error, run } = useRun();
    const start = () => run(async () => onDone(await studentGrowthApi.startRound({
        academicYear: scope.academicYear, cycleId: round._id, classId: classroom.id, ...(traitId ? { focusTrait: traitId } : {})
    })));
    return (
        <div className="sg-row">
            <Picker label={t('record.trait')} value={traitId} onChange={setTraitId} options={[['', t('record.noTrait')], ...traits.map((row) => [row._id, row.name])]} />
            <button type="button" className="sg-button is-main" disabled={busy} onClick={start}>{busy ? t('saving') : t('round.start', { name: classText(classroom) })}</button>
            {error && <p role="alert" className="sg-error">{error}</p>}
        </div>
    );
};

/** The records of the class in one round, and what can be done with the round. */
const Round = ({ scope, classroom, rounds, traits, recordLink }) => {
    const { t } = useGrowthText();
    const [roundId, setRoundId] = useState(rounds.find((row) => row.status === 'published')?._id || '');
    const [said, setSaid] = useState('');
    const { busy, error, run } = useRun();
    const load = useCallback((signal) => studentGrowthApi.classRecords({
        academicYear: scope.academicYear, classId: classroom.id, ...(roundId ? { cycleId: roundId } : {})
    }, signal), [scope.academicYear, classroom.id, roundId]);
    const page = useGrowth(load);
    const round = rounds.find((row) => row._id === roundId);
    const traitNames = new Map(traits.map((row) => [row._id, row.name]));
    const done = ({ created, skipped }) => { setSaid(`${t('round.started', { count: created })} ${t('round.already', { count: skipped })}`); page.reload(); };
    return (
        <>
            <section className="sg-card is-small" aria-label={t('record.round')}>
                <div className="sg-between">
                    <Picker label={t('record.round')} value={roundId} onChange={(id) => { setRoundId(id); setSaid(''); }} options={[['', t('round.all')], ...rounds.map((row) => [row._id, row.title])]} />
                    {round && (
                        <button type="button" className="sg-button" disabled={busy || !page.data?.length} onClick={() => run(() => studentGrowthApi.roundFile({ academicYear: scope.academicYear, cycleId: roundId, classId: classroom.id }))}>
                            <HiOutlineArrowDownTray size={18} aria-hidden="true" />{t('round.export')}
                        </button>
                    )}
                </div>
                {scope.canWritePlp && round?.status === 'published' && <StartRound scope={scope} classroom={classroom} round={round} traits={traits} onDone={done} />}
                {rounds.length === 0 && <p className="sg-muted">{t('record.noRounds')}</p>}
                {said && <p role="status" className="sg-good">{said}</p>}
                {error && <p role="alert" className="sg-error">{error}</p>}
            </section>
            <Loaded state={page} empty={page.data?.length === 0 ? t('round.none') : ''}>
                {(rows) => (
                    <div className="sg-card sg-table">
                        <table>
                            <thead><tr>{['student', 'round', 'traits', 'notes', 'award', 'status'].map((key) => <th key={key} scope="col">{t(`round.columns.${key}`)}</th>)}</tr></thead>
                            <tbody>
                                {rows.filter((row) => row.student).map((row) => (
                                    <tr key={row._id}>
                                        <th scope="row"><span className="sg-name"><Avatar name={nameOf(row.student)} /><Link to={recordLink(row.student._id, row._id)}>{nameOf(row.student)}</Link></span></th>
                                        <td data-label={t('round.columns.round')}>{row.cycle?.title || t('record.noRound')}</td>
                                        <td data-label={t('round.columns.traits')}>{(row.observedTraitIds || []).map((id) => traitNames.get(id)).filter(Boolean).join(t('comma')) || <span className="sg-muted">{t('scores.nothing')}</span>}</td>
                                        <td data-label={t('round.columns.notes')}><strong className="sg-count">{row.evidenceCount || 0}</strong></td>
                                        <td data-label={t('round.columns.award')}>{t(`round.awards.${row.awardDecision || 'none'}`)}</td>
                                        <td data-label={t('round.columns.status')}><span className="sg-pill">{t(`recordStates.${row.status}`)}</span></td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </Loaded>
        </>
    );
};

const Leaderboard = ({ scope, classroom, rounds, traits, recordLink }) => {
    const { t } = useGrowthText();
    const [roundId, setRoundId] = useState('');
    const [traitId, setTraitId] = useState('all');
    const load = useCallback((signal) => studentGrowthApi.leaderboard({
        academicYear: scope.academicYear, classId: classroom.id, traitId, limit: 100, ...(roundId ? { cycleId: roundId } : {})
    }, signal), [scope.academicYear, classroom.id, traitId, roundId]);
    const page = useGrowth(load);
    return (
        <>
            <div className="sg-row" role="group" aria-label={t('filters')}>
                <Picker label={t('columns.trait')} value={traitId} onChange={setTraitId} options={[['all', t('round.allTraits')], ...traits.map((row) => [row._id, row.name])]} />
                <Picker label={t('record.round')} value={roundId} onChange={setRoundId} options={[['', t('round.all')], ...rounds.map((row) => [row._id, row.title])]} />
            </div>
            <Loaded state={page} empty={page.data?.rows.length === 0 ? t('round.none') : ''}>
                {({ rows }) => (
                    <div className="sg-card sg-table">
                        <table>
                            <thead><tr>{['place', 'student', 'round', 'notes'].map((key) => <th key={key} scope="col">{t(`round.columns.${key}`)}</th>)}</tr></thead>
                            <tbody>
                                {rows.filter((row) => row.record.student).map(({ rank, matchedEvidenceCount, record }) => (
                                    <tr key={record._id}>
                                        <td data-label={t('round.columns.place')}><strong className="sg-count">{rank}</strong></td>
                                        <th scope="row"><span className="sg-name"><Avatar name={nameOf(record.student)} /><Link to={recordLink(record.student._id, record._id)}>{nameOf(record.student)}</Link></span></th>
                                        <td data-label={t('round.columns.round')}>{record.cycle?.title || t('record.noRound')}</td>
                                        <td data-label={t('round.columns.notes')}>{matchedEvidenceCount}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </Loaded>
        </>
    );
};

const NotesFile = ({ scope, classroom, rounds, traits }) => {
    const { t } = useGrowthText();
    const [roundId, setRoundId] = useState('');
    const [traitId, setTraitId] = useState(traits[0]?._id || '');
    const { busy, error, run } = useRun();
    const save = (event) => {
        event.preventDefault();
        run(() => studentGrowthApi.notesFile({ academicYear: scope.academicYear, classId: classroom.id, traitId, ...(roundId ? { cycleId: roundId } : {}) }));
    };
    return (
        <form className="sg-card" aria-label={t('round.csv')} onSubmit={save}>
            <p className="sg-muted">{t('round.csvHelp')}</p>
            <div className="sg-row">
                <Picker label={t('columns.trait')} value={traitId} onChange={setTraitId} options={traits.map((row) => [row._id, row.name])} />
                <Picker label={t('record.round')} value={roundId} onChange={setRoundId} options={[['', t('round.all')], ...rounds.map((row) => [row._id, row.title])]} />
                <button type="submit" className="sg-button is-main" disabled={busy || !traitId}><HiOutlineArrowDownTray size={18} aria-hidden="true" />{t(busy ? 'saving' : 'round.download')}</button>
            </div>
            {error && <p role="alert" className="sg-error">{error}</p>}
        </form>
    );
};

const TOOLS = { round: Round, leaderboard: Leaderboard, csv: NotesFile };

/** The tools for a whole class, one at a time, opened from "More" on the Students tab. */
export default function ClassTools({ tool, scope, classroom, traits, picker, backLink, recordLink }) {
    const { t } = useGrowthText();
    const load = useCallback((signal) => studentGrowthApi.rounds(scope.academicYear, signal), [scope.academicYear]);
    const page = useGrowth(load);
    const Tool = TOOLS[tool];
    return (
        <>
            <div className="sg-between">
                <div className="sg-name is-big">
                    <Link className="sg-button is-icon" to={backLink} aria-label={t('student.back')}><HiOutlineArrowLeft size={20} aria-hidden="true" className="sg-flip" /></Link>
                    <h2>{t(`round.tools.${tool}`)}</h2>
                </div>
                {picker}
            </div>
            <Loaded state={page}>
                {(rounds) => <Tool key={classroom.id} scope={scope} classroom={classroom} traits={traits} rounds={rounds.filter((row) => row.status !== 'draft')} recordLink={recordLink} />}
            </Loaded>
        </>
    );
}
