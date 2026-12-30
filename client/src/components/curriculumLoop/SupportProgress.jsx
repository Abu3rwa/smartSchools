import { useTranslation } from 'react-i18next';
import { progressLine } from '../../utils/supportSteps';
import './SupportProgress.css';

const MARKS = { done: '✓', now: '●', missed: '✕', next: '○' };

/**
 * One student's way through support: Helped, Quiz, Done, and the step they are
 * on in words. The dashboard and Academic Excellence both use it, so the two
 * never say different things.
 */
const SupportProgress = ({ step, percent = null }) => {
    const { t, ready } = useTranslation('respond', { keyPrefix: 'progress', useSuspense: false });
    if (!ready) return null;
    return (
        <span className="sp">
            <span className="sp-line" aria-hidden="true">
                {progressLine(step).map(({ point, state }) => (
                    <i key={point} data-state={state}><b>{MARKS[state]}</b>{t(`points.${point}`)}</i>
                ))}
            </span>
            <span className="sp-step">
                {t(`steps.${step || 'none'}`)}
                {percent !== null && ` · ${t('score', { percent: Math.round(percent) })}`}
            </span>
        </span>
    );
};

export default SupportProgress;
