import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
    HiOutlineAcademicCap, HiOutlineEllipsisHorizontal, HiOutlineExclamationTriangle, HiOutlineEye, HiOutlineFaceSmile, HiOutlineLightBulb, HiOutlineStar,
    HiOutlineXMark
} from 'react-icons/hi2';
import { errorText, useGrowthText } from './growthHooks';
import { initials } from './utils/growthRules';

const KIND_ICONS = {
    positive: HiOutlineFaceSmile, observation: HiOutlineEye, reflection: HiOutlineLightBulb, problem: HiOutlineExclamationTriangle
};
const GOAL_ICONS = { character: HiOutlineStar, academic: HiOutlineAcademicCap };

export const KindIcon = ({ kind, size = 20 }) => {
    const Icon = KIND_ICONS[kind] || HiOutlineEye;
    return <Icon size={size} aria-hidden="true" />;
};

export const KindTag = ({ kind }) => {
    const { t } = useGrowthText();
    return <span className={`sg-tag is-${kind}`}><KindIcon kind={kind} size={16} />{t(`kinds.${kind}`)}</span>;
};

export const GoalTag = ({ kind, long = false }) => {
    const { t } = useGrowthText();
    const Icon = GOAL_ICONS[kind] || HiOutlineStar;
    return (
        <span className={`sg-tag is-${kind}`}>
            <Icon size={16} aria-hidden="true" />{t(long ? `goalKindLong.${kind}` : `goalKinds.${kind}`)}
        </span>
    );
};

export const Avatar = ({ name, size = 40 }) => (
    <span className="sg-avatar" aria-hidden="true" style={{ inlineSize: size, blockSize: size }}>{initials(name)}</span>
);

export const Progress = ({ done, total, short = false }) => {
    const { t } = useGrowthText();
    return (
        <span className={`sg-progress${short ? ' is-short' : ''}`}>
            <span className="sg-bar" aria-hidden="true">
                <span style={{ inlineSize: `${total ? Math.round((done / total) * 100) : 0}%` }} />
            </span>
            <span>{t(short ? 'tasksShort' : 'tasksDone', { done, total })}</span>
        </span>
    );
};

/** A dropdown filter. Its name is for screen readers; the choice says the rest. */
export const Picker = ({ label, value, onChange, options, className = '' }) => (
    <select className={`sg-select ${className}`} aria-label={label} value={value} onChange={(event) => onChange(event.target.value)}>
        {options.map(([key, text]) => <option key={key} value={key}>{text}</option>)}
    </select>
);

export const Choices = ({ label, options, value, onPick, tone = '' }) => (
    <div className="sg-row" role="group" aria-label={label}>
        {options.map(([key, text, icon]) => (
            <button key={key} type="button" className={`sg-chip ${tone}`} aria-pressed={value === key} onClick={() => onPick(key)}>
                {icon}{text}
            </button>
        ))}
    </div>
);

/**
 * A short list of actions behind one button. Escape, a click outside and
 * leaving with Tab close it. `items` may hold empty places.
 */
export const MoreMenu = ({ label, text = '', items }) => {
    const [open, setOpen] = useState(false);
    const box = useRef(null);
    const opener = useRef(null);
    const id = useId();
    const shown = items.filter(Boolean);
    useEffect(() => {
        if (!open) return undefined;
        const outside = (event) => { if (!box.current?.contains(event.target)) setOpen(false); };
        document.addEventListener('pointerdown', outside);
        return () => document.removeEventListener('pointerdown', outside);
    }, [open]);
    if (!shown.length) return null;
    return (
        <div
            className="sg-menu"
            ref={box}
            onBlur={(event) => { if (event.relatedTarget && !box.current.contains(event.relatedTarget)) setOpen(false); }}
            onKeyDown={(event) => { if (event.key === 'Escape' && open) { setOpen(false); opener.current.focus(); } }}
        >
            <button ref={opener} type="button" className={`sg-button${text ? '' : ' is-icon'}`} aria-label={label} aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
                <HiOutlineEllipsisHorizontal size={20} aria-hidden="true" />{text}
            </button>
            {open && (
                <ul id={id}>
                    {shown.map(({ key, text: words, to, onClick, danger, disabled }) => (
                        <li key={key}>
                            {to
                                ? <Link to={to} onClick={() => setOpen(false)}>{words}</Link>
                                : <button type="button" className={danger ? 'is-danger' : undefined} disabled={disabled} onClick={() => { setOpen(false); opener.current.focus(); onClick(); }}>{words}</button>}
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
};

export const Dialog = ({ title, onClose, children, wide = false }) => {
    const { t } = useGrowthText();
    const box = useRef(null);
    const id = useId();
    useEffect(() => {
        const element = box.current;
        element.showModal();
        return () => element.close();
    }, []);
    return (
        <dialog ref={box} className={`sg-dialog${wide ? ' is-wide' : ''}`} aria-labelledby={id} onCancel={(event) => { event.preventDefault(); onClose(); }}>
            <header className="sg-between">
                <h2 id={id}>{title}</h2>
                <button type="button" className="sg-button is-icon is-plain" aria-label={t('close')} onClick={onClose}><HiOutlineXMark size={22} aria-hidden="true" /></button>
            </header>
            {children}
        </dialog>
    );
};

/** A label, its field and, when the words need it, who reads them. */
export const Field = ({ label, hint, long = false, ...field }) => {
    const id = useId();
    const Box = long ? 'textarea' : 'input';
    return (
        <div className="sg-field">
            <label className="sg-label" htmlFor={id}>{label}</label>
            <Box id={id} className="sg-input" dir="auto" aria-describedby={hint ? `${id}-hint` : undefined} {...(long ? { rows: 3 } : {})} {...field} />
            {hint && <p id={`${id}-hint`} className="sg-small">{hint}</p>}
        </div>
    );
};

/** Loading, failed and empty in one place; the children show once there is data. */
export const Loaded = ({ state, empty, children }) => {
    const { t } = useGrowthText();
    if (state.error && !state.data) {
        return (
            <div className="sg-card sg-message" role="alert">
                <p>{errorText(state.error, t)}</p>
                <button type="button" className="sg-button" onClick={state.reload}>{t('retry')}</button>
            </div>
        );
    }
    if (!state.data) return <div className="sg-card sg-waiting" role="status">{t('loading')}</div>;
    if (empty) return <div className="sg-card sg-message"><p>{empty}</p></div>;
    return children(state.data);
};
