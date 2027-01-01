import { useCallback, useRef, useState } from 'react';
import { studentGrowthApi } from '../../api/studentGrowthApi';
import { useGrowth, useGrowthText, useRun } from './growthHooks';
import { Dialog, Loaded } from './parts';
import { newKey } from './utils/growthRules';

/** Gives the same goal and tasks to other students of the class, as their own plan. */
export default function CopyGoal({ goal, onClose }) {
    const { t } = useGrowthText();
    const load = useCallback((signal) => studentGrowthApi.copyTargets(goal.id, signal), [goal.id]);
    const page = useGrowth(load);
    const [chosen, setChosen] = useState([]);
    const [withDates, setWithDates] = useState(false);
    const [result, setResult] = useState(null);
    const { busy, error, run } = useRun();
    const key = useRef(newKey().replaceAll('_', '-'));
    const flip = (id) => setChosen((now) => (now.includes(id) ? now.filter((other) => other !== id) : [...now, id]));
    const copy = () => run(async () => {
        setResult(await studentGrowthApi.copyGoal(goal.id, {
            destinationStudentIds: chosen, copyDueDates: withDates, copyOperationId: key.current
        }));
    });
    const failed = result?.some((row) => row.notificationWarnings?.length > 0);
    return (
        <Dialog title={t('copy.title')} onClose={onClose}>
            <p><strong dir="auto">{goal.title}</strong></p>
            <p className="sg-muted">{goal.tasks.length ? t('copy.withTasks', { count: goal.tasks.length }) : t('copy.noTasks')} {t('copy.never')}</p>
            {result ? (
                <>
                    <p role="status" className="sg-good">{t('copy.done', { count: result.length })}</p>
                    {failed && <p role="alert" className="sg-error">{t('copy.noticeFailed')}</p>}
                    <div className="sg-row"><button type="button" className="sg-button is-main" onClick={onClose}>{t('close')}</button></div>
                </>
            ) : (
                <Loaded state={page} empty={page.data?.length === 0 ? t('copy.none') : ''}>
                    {(rows) => (
                        <>
                            <fieldset className="sg-others is-tall">
                                <legend className="sg-label">{t('copy.who')}</legend>
                                {rows.map((row) => (
                                    <label key={row.studentId}>
                                        <input type="checkbox" checked={chosen.includes(row.studentId)} disabled={row.recordStatus === 'locked'} onChange={() => flip(row.studentId)} />
                                        {[row.student?.firstName, row.student?.lastName].filter(Boolean).join(' ')}
                                        {row.recordStatus === 'locked' && <span className="sg-small">{t('recordStates.locked')}</span>}
                                    </label>
                                ))}
                            </fieldset>
                            <label className="sg-check"><input type="checkbox" checked={withDates} onChange={(event) => setWithDates(event.target.checked)} />{t('copy.dates')}</label>
                            {error && <p role="alert" className="sg-error">{error}</p>}
                            <div className="sg-row">
                                <button type="button" className="sg-button is-main" disabled={busy || !chosen.length} onClick={copy}>{busy ? t('saving') : t('copy.give', { count: chosen.length })}</button>
                                <button type="button" className="sg-button" onClick={onClose}>{t('cancel')}</button>
                            </div>
                        </>
                    )}
                </Loaded>
            )}
        </Dialog>
    );
}
