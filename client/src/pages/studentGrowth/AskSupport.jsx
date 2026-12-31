import { useNavigate } from 'react-router-dom';
import { HiOutlineHeart } from 'react-icons/hi2';
import { useCanAskSupport, useGrowthText } from './growthHooks';

/** Opens the Student Support form with the student and the notes ready. */
export default function AskSupport({ classId, studentId, note, main = false }) {
    const { t } = useGrowthText();
    const navigate = useNavigate();
    if (!useCanAskSupport()) return null;
    return (
        <button
            type="button"
            className={`sg-button${main ? ' is-main' : ''}`}
            onClick={() => navigate('/portal/support', { state: { newCase: { classId, studentId, note } } })}
        >
            <HiOutlineHeart size={18} aria-hidden="true" />{t('askSupport')}
        </button>
    );
}
