import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { HiOutlinePlus } from 'react-icons/hi2';
import { fetchBehaviorSettings } from '../../api/behaviorApi';
import { studentGrowthApi } from '../../api/studentGrowthApi';
import BehaviorSetupGate from '../behavior/BehaviorManagementPage/consequences/BehaviorSetupGate';
import LadderSetupPanel, { TemplateSetupPanel } from '../behavior/BehaviorManagementPage/consequences/LadderSetupPanel';
import RulesSetupPanel from '../behavior/BehaviorManagementPage/consequences/RulesSetupPanel';
import '../behavior/BehaviorManagementPage/consequences/consequences.css';
import PlpAdminConfigPage from '../plp/PlpAdminConfigPage';
import PlpSupervisorAssignmentsPage from '../plp/PlpSupervisorAssignmentsPage';
import { errorText, placeName, useDates, useGrowth, useGrowthText } from './growthHooks';
import { Loaded } from './parts';
import { FIRST_PLACES, GROWTH_PATH } from './utils/growthRules';

const PARTS = ['places', 'traits', 'rounds', 'rules', 'supervisors'];
const sameName = (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase();

const Shown = ({ on }) => {
    const { t } = useGrowthText();
    return <span className={`sg-pill is-${on ? 'done' : 'todo'}`}>{t(on ? 'settings.shown' : 'settings.hidden')}</span>;
};

const Places = ({ initial, onSaved }) => {
    const { t, i18n } = useGrowthText();
    const [places, setPlaces] = useState(initial);
    const [editing, setEditing] = useState(null);
    const [draft, setDraft] = useState({ en: '', ar: '' });
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const live = places.filter((row) => row.isActive);

    const save = async (next) => {
        setBusy(true);
        setError('');
        try {
            const saved = await studentGrowthApi.savePlaces(next);
            setPlaces(saved);
            setEditing(null);
            onSaved();
            return true;
        } catch (failure) {
            setError(errorText(failure, t));
            return false;
        } finally {
            setBusy(false);
        }
    };
    const check = (row, others) => {
        if (!row.en.trim() || !row.ar.trim()) return t('errors.PLACE_NAME_MISSING');
        return others.some((other) => sameName(other.en, row.en) || sameName(other.ar, row.ar)) ? t('errors.PLACE_DUPLICATE') : '';
    };
    const add = async (event) => {
        event.preventDefault();
        const problem = check(draft, places);
        if (problem) return setError(problem);
        if (await save([...places, { ...draft, isActive: true }])) setDraft({ en: '', ar: '' });
        return undefined;
    };
    const rename = (event) => {
        event.preventDefault();
        const problem = check(editing, places.filter((row) => row.key !== editing.key));
        if (problem) return setError(problem);
        return save(places.map((row) => (row.key === editing.key ? { ...row, en: editing.en, ar: editing.ar } : row)));
    };

    return (
        <div className="sg-columns">
            <section className="sg-card sg-main" aria-labelledby="sg-places">
                <div className="sg-between"><h2 id="sg-places">{t('settings.placesTitle')}</h2><span className="sg-muted" role="status">{t('settings.shownCount', { count: live.length })}</span></div>
                <ul className="sg-plain-list is-lined">
                    {places.map((row) => (editing?.key === row.key ? (
                        <li key={row.key}>
                            <form className="sg-row" onSubmit={rename}>
                                <input className="sg-input sg-grow" autoFocus maxLength={80} dir="ltr" lang="en" aria-label={t('settings.nameEn')} value={editing.en} onChange={(event) => setEditing({ ...editing, en: event.target.value })} />
                                <input className="sg-input sg-grow" maxLength={80} dir="rtl" lang="ar" aria-label={t('settings.nameAr')} value={editing.ar} onChange={(event) => setEditing({ ...editing, ar: event.target.value })} />
                                <button type="submit" className="sg-button is-main" disabled={busy}>{t('save')}</button>
                                <button type="button" className="sg-button" onClick={() => { setEditing(null); setError(''); }}>{t('cancel')}</button>
                            </form>
                        </li>
                    ) : (
                        <li key={row.key} className="sg-setting">
                            <div className="sg-grow"><strong lang="en" dir="ltr">{row.en}</strong><span className="sg-muted" lang="ar" dir="rtl">{row.ar}</span></div>
                            <Shown on={row.isActive} />
                            <button type="button" className="sg-button" disabled={busy} aria-label={t('settings.renameIt', { name: placeName(row, i18n.language) })} onClick={() => { setError(''); setEditing(row); }}>{t('settings.rename')}</button>
                            <button type="button" className="sg-button" disabled={busy || (row.isActive && live.length === 1)}
                                aria-label={t(row.isActive ? 'settings.hideIt' : 'settings.showIt', { name: placeName(row, i18n.language) })}
                                onClick={() => save(places.map((other) => (other.key === row.key ? { ...other, isActive: !other.isActive } : other)))}>{t(row.isActive ? 'settings.hide' : 'settings.show')}</button>
                        </li>
                    )))}
                </ul>
            </section>
            <div className="sg-side is-narrow">
                <form className="sg-card is-small" aria-labelledby="sg-add-place" onSubmit={add}>
                    <h2 id="sg-add-place">{t('settings.addPlace')}</h2>
                    <label className="sg-label">{t('settings.nameEn')}<input className="sg-input" lang="en" dir="ltr" maxLength={80} value={draft.en} onChange={(event) => { setDraft({ ...draft, en: event.target.value }); setError(''); }} /></label>
                    <label className="sg-label">{t('settings.nameAr')}<input className="sg-input" lang="ar" dir="rtl" maxLength={80} value={draft.ar} onChange={(event) => { setDraft({ ...draft, ar: event.target.value }); setError(''); }} /></label>
                    {error && <p role="alert" className="sg-error">{error}</p>}
                    <button type="submit" className="sg-button is-main" disabled={busy}><HiOutlinePlus size={18} aria-hidden="true" />{t('settings.addPlace')}</button>
                </form>
                <section className="sg-card is-small" aria-labelledby="sg-preview">
                    <h2 id="sg-preview">{t('settings.teachersSee')}</h2>
                    <p className="sg-label">{t('problem.where')}</p>
                    <div className="sg-row is-tight">
                        {live.slice(0, FIRST_PLACES).map((row) => <span key={row.key} className="sg-chip is-still">{placeName(row, i18n.language)}</span>)}
                        {live.length > FIRST_PLACES && <span className="sg-chip is-still">{t('more')}</span>}
                    </div>
                    <p className="sg-small">{t('settings.placesStay')}</p>
                </section>
            </div>
        </div>
    );
};

const MonthPicker = ({ value, onChange, label }) => {
    const { t, i18n } = useGrowthText();
    const months = [9, 10, 11, 12, 1, 2, 3, 4, 5, 6, 7, 8];
    return (
        <select className="sg-select" aria-label={label} value={value || ''} onChange={(event) => onChange(event.target.value ? Number(event.target.value) : null)}>
            <option value="">{t('settings.anyMonth')}</option>
            {months.map((month) => <option key={month} value={month}>{new Date(2026, month - 1, 1).toLocaleDateString(i18n.language, { month: 'long' })}</option>)}
        </select>
    );
};

const Traits = ({ traits, onSaved }) => {
    const { t } = useGrowthText();
    const [editing, setEditing] = useState(null);
    const [draft, setDraft] = useState({ name: '', month: null });
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const run = async (action) => {
        setBusy(true);
        setError('');
        try {
            await action();
            onSaved();
            return true;
        } catch (failure) {
            setError(errorText(failure, t));
            return false;
        } finally {
            setBusy(false);
        }
    };
    const check = (name, others) => {
        if (!name.trim()) return t('settings.traitName');
        return others.some((row) => sameName(row.name, name)) ? t('settings.traitTwice') : '';
    };
    const add = async (event) => {
        event.preventDefault();
        const name = draft.name.trim();
        const problem = check(name, traits);
        if (problem) return setError(problem);
        const payload = { name, code: name.toUpperCase().replace(/\s+/g, '_'), month: draft.month, isActive: true, displayOrder: 0 };
        if (await run(() => studentGrowthApi.createTrait(payload))) setDraft({ name: '', month: null });
        return undefined;
    };
    const rename = async (event) => {
        event.preventDefault();
        const problem = check(editing.name, traits.filter((row) => row._id !== editing.id));
        if (problem) return setError(problem);
        if (await run(() => studentGrowthApi.updateTrait(editing.id, { name: editing.name.trim() }))) setEditing(null);
        return undefined;
    };
    return (
        <div className="sg-columns">
            <section className="sg-card sg-main" aria-labelledby="sg-traits">
                <h2 id="sg-traits">{t('settings.traitsTitle')}</h2>
                <p className="sg-muted">{t('settings.focusHelp')}</p>
                {!traits.length && (
                    <div className="sg-row">
                        <p>{t('settings.noTraits')}</p>
                        <button type="button" className="sg-button" disabled={busy} onClick={() => run(() => studentGrowthApi.seedTraits())}>{t('settings.starter')}</button>
                    </div>
                )}
                <ul className="sg-plain-list is-lined">
                    {traits.map((row) => (
                        <li key={row._id} className="sg-setting">
                            {editing?.id === row._id ? (
                                <form className="sg-row sg-grow" onSubmit={rename}>
                                    <input className="sg-input sg-grow" autoFocus maxLength={60} aria-label={t('settings.traitName')} value={editing.name} onChange={(event) => setEditing({ ...editing, name: event.target.value })} />
                                    <button type="submit" className="sg-button is-main" disabled={busy}>{t('save')}</button>
                                    <button type="button" className="sg-button" onClick={() => { setEditing(null); setError(''); }}>{t('cancel')}</button>
                                </form>
                            ) : (
                                <>
                                    <strong className="sg-grow" dir="auto">{row.name}</strong>
                                    <MonthPicker label={t('settings.focusOf', { name: row.name })} value={row.month} onChange={(month) => run(() => studentGrowthApi.updateTrait(row._id, { month }))} />
                                    <Shown on={row.isActive} />
                                    <button type="button" className="sg-button" disabled={busy} aria-label={t('settings.renameIt', { name: row.name })} onClick={() => { setError(''); setEditing({ id: row._id, name: row.name }); }}>{t('settings.rename')}</button>
                                    <button type="button" className="sg-button" disabled={busy} aria-label={t(row.isActive ? 'settings.hideIt' : 'settings.showIt', { name: row.name })}
                                        onClick={() => run(() => studentGrowthApi.updateTrait(row._id, { isActive: !row.isActive }))}>{t(row.isActive ? 'settings.hide' : 'settings.show')}</button>
                                </>
                            )}
                        </li>
                    ))}
                </ul>
            </section>
            <div className="sg-side is-narrow">
                <form className="sg-card is-small" aria-labelledby="sg-add-trait" onSubmit={add}>
                    <h2 id="sg-add-trait">{t('settings.addTrait')}</h2>
                    <label className="sg-label">{t('settings.name')}<input className="sg-input" dir="auto" maxLength={60} value={draft.name} onChange={(event) => { setDraft({ ...draft, name: event.target.value }); setError(''); }} /></label>
                    <div className="sg-label">{t('settings.focus')}<MonthPicker label={t('settings.focus')} value={draft.month} onChange={(month) => setDraft({ ...draft, month })} /></div>
                    {error && <p role="alert" className="sg-error">{error}</p>}
                    <button type="submit" className="sg-button is-main" disabled={busy}><HiOutlinePlus size={18} aria-hidden="true" />{t('settings.addTrait')}</button>
                    <p className="sg-small">{t('settings.traitsStay')}</p>
                </form>
            </div>
        </div>
    );
};

const Rules = ({ onChanged }) => {
    const { t } = useGrowthText();
    const { language } = useDates();
    const load = useCallback(() => fetchBehaviorSettings().then((payload) => payload?.settings || {}), []);
    const page = useGrowth(load);
    return (
        <Loaded state={page}>
            {(settings) => (settings.enabled ? (
                <div className="bc-workspace" lang={language} aria-label={t('settings.parts.rules')}>
                    <RulesSetupPanel isAdmin settings={settings} onSaved={() => { page.reload(); onChanged(); }} />
                    <LadderSetupPanel isAdmin onTypesChanged={() => {}} />
                    <TemplateSetupPanel isAdmin />
                </div>
            ) : <BehaviorSetupGate isAdmin onEnabled={async () => { page.reload(); onChanged(); }} />)}
        </Loaded>
    );
};

export default function SettingsTab({ part, places, traits, reloadScope, reloadTraits }) {
    const { t } = useGrowthText();
    const open = PARTS.includes(part) ? part : 'places';
    return (
        <>
            <nav className="sg-row is-tight" aria-label={t('tabs.settings')}>
                {PARTS.map((key) => (
                    <Link key={key} className="sg-chip is-round" aria-current={open === key ? 'page' : undefined} to={`${GROWTH_PATH}?tab=settings&part=${key}`}>{t(`settings.parts.${key}`)}</Link>
                ))}
            </nav>
            {open === 'places' && <Places initial={places} onSaved={reloadScope} />}
            {open === 'traits' && <Traits traits={traits} onSaved={reloadTraits} />}
            {open === 'rounds' && <PlpAdminConfigPage />}
            {open === 'rules' && <Rules onChanged={reloadScope} />}
            {open === 'supervisors' && <PlpSupervisorAssignmentsPage />}
        </>
    );
}
