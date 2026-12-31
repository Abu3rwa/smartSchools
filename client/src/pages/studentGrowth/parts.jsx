import {
    HiOutlineAcademicCap, HiOutlineExclamationTriangle, HiOutlineEye, HiOutlineFaceSmile, HiOutlineLightBulb, HiOutlineStar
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
